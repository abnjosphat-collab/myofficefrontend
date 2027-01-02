// app/compressors/useCompressorsData.ts — the compressor tracker's data layer.
// Rebuilt 2026-12-16 with the register page: the register, one call for the day's
// readings, one call for upcoming services, and a unit's history only when its
// drawer opens (the old hook fetched every section and every unit's history up
// front). Every section reports its own failure, so a failed call is shown as a
// failure with a retry, never as empty data. All writes throw, so the caller can
// show the reason and keep what the user typed.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import { SERVICE_INTERVALS, localDateString, readingProblems } from './calcCompressors';
import type { Compressor, PreviousReading, ReadingRow, UpcomingService } from './types';

export { SERVICE_INTERVALS };

const messageOf = (e: unknown, fallback: string) => {
  const raw = e instanceof Error && e.message ? e.message : fallback;
  // The database's check-constraint failure is not something a person can act on.
  return raw.includes('violates check constraint') || raw.includes('chk_daily_loaded_positive')
    ? 'Loaded hours must be positive and cannot exceed running hours.' : raw;
};

export interface Section<T> { data: T; error: string | null; loading: boolean; loaded: boolean; }

/** One independently loaded block of the page. Stale data is kept when a reload fails; a newer request wins. */
function useSection<T>(initial: T, fetcher: () => Promise<T>, deps: ReadonlyArray<unknown>, label: string) {
  const [state, setState] = useState<Section<T>>({ data: initial, error: null, loading: true, loaded: false });
  const latest = useRef(0);
  const fetchRef = useRef(fetcher);
  useEffect(() => { fetchRef.current = fetcher; });
  useEffect(() => {
    const request = ++latest.current;
    setState(s => ({ ...s, loading: true }));
    fetchRef.current().then(
      data => { if (request === latest.current) setState({ data, error: null, loading: false, loaded: true }); },
      e => { if (request === latest.current) setState(s => ({ ...s, error: messageOf(e, `${label} could not be loaded.`), loading: false })); },
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

const asArray = <T,>(raw: unknown, what: string): T[] => {
  if (!Array.isArray(raw)) throw new Error(`${what} returned an unexpected response.`);
  return raw as T[];
};

export interface ReadingInput { running: number; loaded: number; pressure: number; temperature: number; notes: string }

/** One unit of the Month payload: predecessor, in-month cumulative readings, completions. */
export interface MonthPayloadUnit {
  compressor_id: number;
  name: string;
  status: string;
  initial_running?: number | null;
  initial_loaded?: number | null;
  predecessor?: { date: string; total_running_hours: number; total_loaded_hours: number } | null;
  readings: { date: string; total_running_hours: number; total_loaded_hours: number; updated_at?: string | null }[];
  completions: { at_hours?: number | null; service_type?: string | null }[];
}

export interface MonthPayload { month: string; days_in_month: number; milestones: number[]; units: MonthPayloadUnit[] }

export type DayOutcomeStatus = 'saved' | 'needs_correction' | 'conflict' | 'error';

export interface DayBatchOutcome {
  compressor_id: number | string;
  status: DayOutcomeStatus;
  message?: string;
  running?: number;
  loaded?: number;
  updated_at?: string;
}

export interface DayBatchRow { compressor_id: number; running: number; loaded: number; expected_updated_at?: string | null }
export interface TrackingDetails { initial_total_running: number; initial_total_loaded: number }
export interface NewCompressor { equipment_id: number; status: string; initial_total_running: number; initial_total_loaded: number }

/** The reading before `date` for one unit, from its saved rows (or its starting meter when it has none yet). */
export function previousOf(rows: ReadingRow[], date: string, c: Compressor): PreviousReading {
  const prior = [...rows].filter(r => r.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  return prior
    ? { total_running_hours: prior.total_running_hours, total_loaded_hours: prior.total_loaded_hours, date: prior.date }
    : { total_running_hours: c.initial_total_running || 0, total_loaded_hours: c.initial_total_loaded || 0, date: 'Initial' };
}

export function useCompressorsData(date: string) {
  const [version, setVersion] = useState(0);

  const register = useApiList<Compressor>('/api/compressors/compressors');
  const { items: compressors } = register;

  const services = useSection<UpcomingService[]>([], async () => asArray<UpcomingService>(await api.get('/api/compressors/service-due'), 'Upcoming services'), [version], 'Upcoming services');
  // Every unit that already has a reading on the chosen date — one call for the whole fleet.
  const today = useSection<ReadingRow[]>([], async () => {
    const r = await api.get<{ data?: ReadingRow[] }>(`/api/compressors/readings/date/${date}`);
    return asArray<ReadingRow>(r?.data ?? [], 'Readings for the day');
  }, [version, date], 'Readings for the day');
  const todayIds = new Set(today.data.map(r => r.compressor_id).filter((id): id is number => typeof id === 'number'));

  const refresh = useCallback(async () => { setVersion(v => v + 1); await register.refetch(); }, [register]);

  /** One unit's saved readings, oldest first. Throws on failure so the drawer can say history is unavailable. */
  const loadHistory = useCallback(async (id: number): Promise<ReadingRow[]> => {
    try {
      const r = await api.get<{ data?: ReadingRow[] }>(`/api/compressors/readings/${id}/detailed`);
      return [...(r.data ?? [])].sort((a, b) => a.date.localeCompare(b.date));
    } catch (e) { throw new Error(messageOf(e, 'Reading history could not be loaded.')); }
  }, []);

  const saveReading = async (id: number, previous: PreviousReading | undefined, input: ReadingInput) => {
    const problems = readingProblems(previous, input.running, input.loaded);
    const first = problems.running ?? problems.loaded;
    if (first) throw new Error(first);
    try {
      await api.post('/api/compressors/daily-entries/cumulative', { compressor_id: id, date, current_total_running: input.running, current_total_loaded: input.loaded, pressure: input.pressure, temperature: input.temperature, notes: input.notes });
    } catch (e) { throw new Error(messageOf(e, 'The reading could not be saved.')); }
    await refresh();
  };

  const changeStatus = async (id: number, status: string) => {
    try { await api.patch(`/api/compressors/compressors/${id}/status`, { status }); } catch (e) { throw new Error(messageOf(e, 'The status could not be changed.')); }
    await refresh();
  };

  /** Records the service at the compressor's actual meter. The meter is never rewritten: the next service is
      whatever interval sits past the current reading, so forcing it back to the interval only corrupts history. */
  const completeService = async (id: number, interval: number) => {
    const c = compressors.find(x => x.id === id);
    if (!c) throw new Error('That compressor is no longer in the register.');
    try {
      await api.post('/api/compressors/service-records', { compressor_id: id, service_type: `${interval} Hour Service`, service_date: localDateString(new Date()), running_hours_at_service: c.total_running_hours, description: `Completed ${interval} hour service`, is_completed: true });
    } catch (e) { throw new Error(messageOf(e, 'The service could not be recorded.')); }
    await refresh();
  };

  const updateTracking = async (id: number, details: TrackingDetails) => {
    try { await api.put(`/api/compressors/compressors/${id}`, details); } catch (e) { throw new Error(messageOf(e, 'The details could not be saved.')); }
    await refresh();
  };

  const addCompressor = async (input: NewCompressor) => {
    try { await api.post('/api/compressors/compressors', input); } catch (e) { throw new Error(messageOf(e, 'The compressor could not be added.')); }
    await refresh();
  };

  /** One bounded fleet read for the Month grid. Throws on failure — an error is never an empty month. */
  const loadMonth = useCallback(async (month: string): Promise<MonthPayload> => {
    try {
      const r = await api.get<MonthPayload>(`/api/compressors/readings/month?month=${month}`);
      if (!r || !Array.isArray(r.units)) throw new Error('Month readings returned an unexpected response.');
      return r;
    } catch (e) { throw new Error(messageOf(e, 'Month readings could not be loaded.')); }
  }, []);

  /**
   * One date for the whole fleet in a single save. Returns the server's per-row outcomes
   * (saved / needs correction / conflict / not confirmed) instead of assuming success.
   * Throws only when the request itself failed without known outcomes — the caller then
   * reconciles against the saved rows before retrying, never blindly resubmitting.
   */
  const saveDayBatch = async (date: string, rows: DayBatchRow[]): Promise<DayBatchOutcome[]> => {
    try {
      const r = await api.post<{ outcomes?: DayBatchOutcome[] }>('/api/compressors/readings/day/batch', {
        date,
        readings: rows.map(row => ({
          compressor_id: row.compressor_id,
          running: row.running,
          loaded: row.loaded,
          ...(row.expected_updated_at != null ? { expected_updated_at: row.expected_updated_at } : {}),
        })),
      });
      if (!Array.isArray(r?.outcomes)) throw new Error('The save returned an unexpected response.');
      return r.outcomes;
    } catch (e) { throw new Error(messageOf(e, 'Readings could not be saved.')); }
  };

  const removeCompressor = async (id: number) => {
    try { await api.delete(`/api/compressors/compressors/${id}`); } catch (e) { throw new Error(messageOf(e, 'The compressor could not be removed.')); }
    await refresh();
  };

  return {
    register, compressors, services, today, todayIds,
    refresh, loadHistory, saveReading, changeStatus, completeService, updateTracking, addCompressor, removeCompressor,
    loadMonth, saveDayBatch,
  };
}
