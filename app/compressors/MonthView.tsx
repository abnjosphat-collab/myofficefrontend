// app/compressors/MonthView.tsx — one screen for a whole month of fleet readings:
// every tracked compressor listed, the selected day's column carrying both cumulative
// meter inputs, one Save for the changed rows, and a compact service status per row.
// The same drafts and save path drive the phone layout (selected day as a list).
// All dated maths lives in calcMonth.ts; this component only wires state to it.
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, Input, StatusBadge } from '@/components/ui-system';
import { formatDate, formatMonthYear, formatWeekday } from '@/lib/format';
import {
  buildMonth, dayChanges, daysInMonth, parseDraft, shiftMonth,
  type DayDraft, type MonthRow,
} from './calcMonth';
import { localDateString } from './calcCompressors';
import type { DayBatchRow, MonthPayload } from './useCompressorsData';

const fmt = (n: number) => (Math.round(n * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });
const parseDay = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
const dayLabel = (v: string) => `${formatWeekday(parseDay(v))} ${formatDate(parseDay(v))}`;
const monthLabel = (m: string) => { const [y, mo] = m.split('-').map(Number); return formatMonthYear(new Date(y, mo - 1, 1)); };
const keyOf = (date: string, id: number) => `${date}:${id}`;

type RowMessage = { kind: 'correction' | 'conflict' | 'unconfirmed' | 'note'; text: string };

export interface MonthViewProps {
  /** Register units currently shown (search/status filters apply). */
  compressorIds: ReadonlySet<number>;
  onOpenUnit: (id: number) => void;
  loadMonth: (month: string) => Promise<MonthPayload>;
  saveDayBatch: (date: string, rows: DayBatchRow[]) => Promise<{ compressor_id: number | string; status: string; message?: string }[]>;
  /** Called after any confirmed save so register totals/services refresh once. */
  onSaved: () => void;
}

export function MonthView({ compressorIds, onOpenUnit, loadMonth, saveDayBatch, onSaved }: MonthViewProps) {
  const today = localDateString(new Date());
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(today);
  const [payload, setPayload] = useState<MonthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, DayDraft>>({});
  const [messages, setMessages] = useState<Record<string, RowMessage>>({});
  const [saving, setSaving] = useState(false);
  const loadSeq = useRef(0);

  const load = useCallback(async (m: string) => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const data = await loadMonth(m);
      if (seq !== loadSeq.current) return;
      setPayload(data);
      setError(null);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setError(e instanceof Error ? e.message : 'Month readings could not be loaded.');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [loadMonth]);

  useEffect(() => { void load(month); }, [load, month]);

  const rows = useMemo<MonthRow[]>(() => {
    if (!payload) return [];
    const units = payload.units
      .map(u => ({ ...u, compressor_id: Number(u.compressor_id) }))
      .filter(u => compressorIds.size === 0 || compressorIds.has(u.compressor_id));
    return buildMonth(units, month);
  }, [payload, month, compressorIds]);

  const todayStr = today;
  const future = (d: string) => d > todayStr;

  const changeMonth = (delta: number) => {
    const next = shiftMonth(month, delta);
    setMonth(next);
    setSelectedDate(todayStr.startsWith(next) ? todayStr : `${next}-01`);
  };
  const goToday = () => { setMonth(todayStr.slice(0, 7)); setSelectedDate(todayStr); };

  const setDraft = (id: number, field: 'running' | 'loaded', value: string) => {
    const k = keyOf(selectedDate, id);
    setDrafts(prev => {
      const existing = prev[k];
      if (existing) return { ...prev, [k]: { ...existing, [field]: value } };
      const saved = rows.find(r => r.unit.compressor_id === id)?.cells.find(c => c.date === selectedDate)?.reading;
      const seeded: DayDraft = {
        running: saved ? String(saved.total_running_hours) : '',
        loaded: saved ? String(saved.total_loaded_hours) : '',
      };
      return { ...prev, [k]: { ...seeded, [field]: value } };
    });
    setMessages(prev => { if (!prev[k]) return prev; const { [k]: _drop, ...rest } = prev; return rest; });
  };

  const entries = useMemo(
    () => rows.map(row => ({ row, date: selectedDate, draft: drafts[keyOf(selectedDate, row.unit.compressor_id)] })),
    [rows, selectedDate, drafts],
  );
  const changes = useMemo(() => dayChanges(entries), [entries]);
  const readyCount = changes.ready.length;

  /** After a refetch: drafts whose numbers now match the saved meters were saved (lost response); clear them. */
  const reconcileDrafts = useCallback((fresh: MonthRow[]) => {
    setDrafts(prev => {
      const next = { ...prev };
      let changed = false;
      for (const [k, draft] of Object.entries(prev)) {
        const [date, idStr] = k.split(':');
        const row = fresh.find(r => r.unit.compressor_id === Number(idStr));
        const saved = row?.cells.find(c => c.date === date)?.reading;
        if (!saved) continue;
        const run = parseDraft(draft.running);
        const loadV = parseDraft(draft.loaded);
        const matchesSubmitted = (draft.running.trim() === '' || (run !== undefined && Math.abs(run - saved.total_running_hours) < 1e-9))
          && (draft.loaded.trim() === '' || (loadV !== undefined && Math.abs(loadV - saved.total_loaded_hours) < 1e-9));
        const wasTyped = draft.running.trim() !== '' || draft.loaded.trim() !== '';
        if (wasTyped && matchesSubmitted && run !== undefined && loadV !== undefined) {
          delete next[k];
          changed = true;
          setMessages(mm => { if (!mm[k]) return mm; const { [k]: _drop, ...rest } = mm; return rest; });
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const refetch = useCallback(async (): Promise<MonthRow[] | null> => {
    try {
      const data = await loadMonth(month);
      setPayload(data);
      const fresh = buildMonth(data.units.map(u => ({ ...u, compressor_id: Number(u.compressor_id) })), month);
      reconcileDrafts(fresh);
      return fresh;
    } catch { return null; /* keep showing the last confirmed month; the caller reports the save outcome honestly */ }
  }, [loadMonth, month, reconcileDrafts]);

  const save = async () => {
    if (!changes.ready.length || saving) return;
    setSaving(true);
    const submitted = new Map(changes.ready.map(r => [r.compressor_id, r]));
    try {
      const outcomes = await saveDayBatch(selectedDate, changes.ready);
      let savedCount = 0;
      let needsAttention = 0;
      for (const outcome of outcomes) {
        const id = Number(outcome.compressor_id);
        const k = keyOf(selectedDate, id);
        if (outcome.status === 'saved') {
          savedCount++;
          setDrafts(prev => { const { [k]: _drop, ...rest } = prev; return rest; });
          setMessages(prev => {
            const next = { ...prev };
            if (outcome.message) next[k] = { kind: 'note', text: outcome.message };
            else delete next[k];
            return next;
          });
        } else {
          needsAttention++;
          setMessages(prev => ({
            ...prev,
            [k]: {
              kind: outcome.status === 'conflict' ? 'conflict' : outcome.status === 'error' ? 'unconfirmed' : 'correction',
              text: outcome.message ?? 'This reading needs correction.',
            },
          }));
        }
      }
      if (savedCount > 0) onSaved();
      if (needsAttention > 0) {
        toast.error(`${savedCount} saved · ${needsAttention} need${needsAttention === 1 ? 's' : ''} attention for ${dayLabel(selectedDate)}. Drafts are kept below.`);
      } else {
        toast.success(`${savedCount} reading${savedCount === 1 ? '' : 's'} saved for ${dayLabel(selectedDate)}.`);
      }
      void refetch();
    } catch {
      // The request itself failed: nothing is known. Reconcile against saved rows first.
      setMessages(prev => {
        const next = { ...prev };
        for (const id of submitted.keys()) {
          const k = keyOf(selectedDate, id);
          next[k] = { kind: 'unconfirmed', text: 'This save was not confirmed. Checking what was saved…' };
        }
        return next;
      });
      const fresh = await refetch();
      setMessages(prev => {
        const next = { ...prev };
        for (const id of submitted.keys()) {
          const k = keyOf(selectedDate, id);
          if (!next[k]) continue;
          const row = fresh?.find(r => r.unit.compressor_id === id) ?? rows.find(r => r.unit.compressor_id === id);
          const saved = row?.cells.find(c => c.date === selectedDate)?.reading;
          const sub = submitted.get(id)!;
          if (saved && Math.abs(saved.total_running_hours - sub.running) < 1e-9 && Math.abs(saved.total_loaded_hours - sub.loaded) < 1e-9) {
            delete next[k];
          } else {
            next[k] = { kind: 'unconfirmed', text: 'Not confirmed saved. Check the meter, then save again if needed.' };
          }
        }
        return next;
      });
      toast.error('The save was not confirmed. Saved rows were reconciled; the rest kept as drafts.');
    } finally {
      setSaving(false);
    }
  };

  const protocolColor = (kind: RowMessage['kind']) =>
    kind === 'correction' || kind === 'conflict' ? 'var(--mo-danger)'
    : kind === 'unconfirmed' ? 'var(--mo-warning)' : 'var(--mo-ink-muted)';

  const draftFor = (id: number, saved?: { total_running_hours: number; total_loaded_hours: number }): DayDraft => {
    const d = drafts[keyOf(selectedDate, id)];
    if (d) return d;
    return {
      running: saved ? String(saved.total_running_hours) : '',
      loaded: saved ? String(saved.total_loaded_hours) : '',
    };
  };

  const prevCaption = (row: MonthRow): string => {
    const prev = row.previousBefore(selectedDate);
    if (!prev) return 'No previous reading on record';
    return `previous on ${formatDate(parseDay(prev.date))}: ${fmt(prev.total_running_hours)} run · ${fmt(prev.total_loaded_hours)} loaded`;
  };

  const serviceTone = (kind: MonthRow['service']['kind']) =>
    kind === 'due' ? 'danger' : kind === 'due-soon' ? 'warning' : kind === 'review' ? 'warning' : 'success';

  const days = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);

  const meterInputs = (row: MonthRow, compact: boolean) => {
    const cell = row.cells.find(c => c.date === selectedDate);
    const draft = draftFor(row.unit.compressor_id, cell?.reading);
    const msg = messages[keyOf(selectedDate, row.unit.compressor_id)];
    const id = row.unit.compressor_id;
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5">
          <Input
            type="number" inputMode="decimal" step="0.1"
            aria-label={`${row.unit.name} running meter for ${selectedDate}`}
            title={`Running meter — ${prevCaption(row)}`}
            className={compact ? 'w-full min-w-0' : 'w-24'}
            value={draft.running}
            onChange={e => setDraft(id, 'running', e.target.value)}
          />
          <Input
            type="number" inputMode="decimal" step="0.1"
            aria-label={`${row.unit.name} loaded meter for ${selectedDate}`}
            title={`Loaded meter — ${prevCaption(row)}`}
            className={compact ? 'w-full min-w-0' : 'w-24'}
            value={draft.loaded}
            onChange={e => setDraft(id, 'loaded', e.target.value)}
          />
        </div>
        {compact && <p className="font-sans text-caption text-ink-muted">{prevCaption(row)}</p>}
        {msg && (
          <p className="font-sans text-caption" style={{ color: protocolColor(msg.kind) }} role="status">{msg.text}</p>
        )}
      </div>
    );
  };

  return (
    <section aria-label="Month readings" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button size="sm" icon="chevron-left" aria-label="Previous month" onClick={() => changeMonth(-1)} />
          <span className="min-w-36 text-center font-sans text-body font-medium text-ink" aria-live="polite">{monthLabel(month)}</span>
          <Button size="sm" icon="chevron-right" aria-label="Next month" onClick={() => changeMonth(1)} />
        </div>
        <Button size="sm" onClick={goToday} disabled={selectedDate === todayStr && month === todayStr.slice(0, 7)}>Today</Button>
        <span className="font-sans text-caption text-ink-muted">
          Editing <span className="font-medium text-ink">{dayLabel(selectedDate)}</span> — type both cumulative meters, Tab through the fleet, then save once.
        </span>
        <span className="ml-auto" />
        <Button
          variant="primary" icon="save" pending={saving} disabled={!readyCount || saving}
          onClick={() => void save()}
        >
          Save readings{readyCount > 0 ? ` (${readyCount})` : ''}
        </Button>
      </div>

      {(changes.incomplete.length > 0 || changes.invalid.length > 0) && (
        <p className="font-sans text-caption" style={{ color: 'var(--mo-warning)' }} role="status">
          {changes.invalid.length > 0 && <>{changes.invalid.length} row{changes.invalid.length === 1 ? '' : 's'} cannot be saved yet (check the message on the row). </>}
          {changes.incomplete.length > 0 && <>{changes.incomplete.length} row{changes.incomplete.length === 1 ? ' has' : 's have'} only one meter entered.</>}
        </p>
      )}

      {error ? (
        <div className="rounded-card border border-line-subtle bg-surface-raised px-4 py-6 text-center" role="alert">
          <p className="font-sans text-body-sm text-ink">{error}</p>
          <Button size="sm" className="mt-3" onClick={() => void load(month)}>Retry</Button>
        </div>
      ) : loading && !payload ? (
        <p className="px-1 py-6 font-sans text-body-sm text-ink-muted" role="status">Loading the month…</p>
      ) : (
        <>
          <p className="font-sans text-caption text-ink-muted">
            Day cells show hours run / loaded since the previous reading. “—” means no reading that day, 0 means the meter did not move,
            and a total marked <span className="text-ink">*</span> excludes a change whose interval crosses the month boundary.
          </p>

          {/* Desktop: one scrollable month grid, selected day editable in place. */}
          <div className="hidden overflow-auto rounded-card border border-line-subtle bg-surface-raised md:block" style={{ maxHeight: '72vh' }}>
            <table className="border-collapse font-sans text-body-sm">
              <caption className="sr-only">Compressor readings for {monthLabel(month)}; {dayLabel(selectedDate)} is being edited</caption>
              <thead className="sticky top-0 z-10 bg-surface">
                <tr>
                  <th scope="col" className="sticky left-0 z-20 min-w-44 bg-surface px-3 py-2 text-left font-medium text-ink">Compressor</th>
                  {days.map(d => (
                    <th key={d} scope="col" className="px-1 py-1 text-center font-medium">
                      <button
                        type="button" disabled={future(d)} aria-pressed={d === selectedDate}
                        aria-label={`${dayLabel(d)}${future(d) ? ' (future)' : ''}`}
                        title={future(d) ? 'Future date' : dayLabel(d)}
                        onClick={() => setSelectedDate(d)}
                        className="focus-ring min-w-10 rounded-sm px-1 py-1 tabular disabled:cursor-not-allowed disabled:opacity-40"
                        style={d === selectedDate ? { background: 'var(--mo-action)', color: 'var(--mo-action-ink)' } : undefined}
                      >
                        {Number(d.slice(8))}
                      </button>
                    </th>
                  ))}
                  <th scope="col" className="min-w-36 px-3 py-2 text-right font-medium text-ink">Month totals</th>
                  <th scope="col" className="min-w-44 px-3 py-2 text-left font-medium text-ink">Service</th>
                </tr>
                <tr aria-hidden="true">
                  <th className="sticky left-0 bg-surface px-3 pb-2 font-normal" />
                  {days.map(d => (
                    <th key={d} className="px-1 pb-2 text-center font-normal">
                      {d === selectedDate && <span className="font-sans text-caption font-medium text-ink">Running · Loaded</span>}
                    </th>
                  ))}
                  <th className="bg-surface" /><th className="bg-surface" />
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const id = row.unit.compressor_id;
                  return (
                    <tr key={id} className="border-t border-line-subtle align-top">
                      <th scope="row" className="sticky left-0 bg-surface-raised px-3 py-2 text-left font-normal">
                        <button type="button" onClick={() => onOpenUnit(id)} className="focus-ring rounded-sm text-left font-medium text-ink hover:underline">
                          {row.unit.name.trim()}
                        </button>
                      </th>
                      {row.cells.map(cell => (
                        <td key={cell.date} className="px-1 py-1 text-center tabular" style={cell.date === selectedDate ? { background: 'var(--mo-surface)' } : undefined}>
                          {cell.date === selectedDate ? meterInputs(row, false) : (
                            !cell.reading ? <span className="text-ink-muted">—</span>
                            : cell.noBaseline ? <span title="First reading — no earlier meter to change against" className="text-ink-muted">{fmt(cell.reading.total_running_hours)}*</span>
                            : cell.invalid ? <span title="Stored meters need review (backwards or loaded above running)" style={{ color: 'var(--mo-danger)' }}>review</span>
                            : (
                              <span title={cell.gapDays && cell.gapDays > 1 ? `Change since ${formatDate(parseDay(cell.date))} minus ${cell.gapDays - 1} missing day${cell.gapDays === 2 ? '' : 's'} (spans ${cell.gapDays} days)` : undefined}>
                                {fmt(cell.runDelta ?? 0)}<span className="text-ink-muted"> / </span>{fmt(cell.loadDelta ?? 0)}
                                {cell.crossesBoundary && <span className="text-ink-muted">*</span>}
                                {cell.gapDays != null && cell.gapDays > 1 && <span className="text-ink-muted"> ·{cell.gapDays}d</span>}
                              </span>
                            )
                          )}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right tabular">
                        {fmt(row.totals.running)} run · {fmt(row.totals.loaded)} loaded
                        {!row.totals.complete && <span className="text-ink" aria-label="incomplete total">*</span>}
                      </td>
                      <td className="px-3 py-2">
                        <button type="button" onClick={() => onOpenUnit(id)} className="focus-ring flex items-center gap-2 rounded-sm text-left" aria-label={`${row.unit.name.trim()} service: ${row.service.label}`}>
                          <StatusBadge tone={serviceTone(row.service.kind)}>{row.service.kind === 'due' ? 'Due' : row.service.kind === 'due-soon' ? 'Due soon' : row.service.kind === 'review' ? 'Review' : 'OK'}</StatusBadge>
                          <span className="text-caption text-ink-muted">{row.service.label}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 && <p className="px-4 py-6 font-sans text-body-sm text-ink-muted">No tracked compressors to show.</p>}
          </div>

          {/* Phone: the selected day as a compact fleet list, same drafts and save. */}
          <div className="flex flex-col gap-2 md:hidden">
            <div className="flex items-center justify-between gap-2">
              <Button size="sm" icon="chevron-left" aria-label="Previous day" onClick={() => {
                const prev = new Date(parseDay(selectedDate).getTime() - 86_400_000);
                const iso = localDateString(prev);
                if (!iso.startsWith(month)) setMonth(iso.slice(0, 7));
                setSelectedDate(iso);
              }} />
              <span className="font-sans text-body-sm font-medium text-ink">{dayLabel(selectedDate)}</span>
              <Button size="sm" icon="chevron-right" aria-label="Next day" disabled={future(selectedDate) && selectedDate >= todayStr} onClick={() => {
                const next = localDateString(new Date(parseDay(selectedDate).getTime() + 86_400_000));
                if (future(next)) return;
                if (!next.startsWith(month)) setMonth(next.slice(0, 7));
                setSelectedDate(next);
              }} />
            </div>
            <div className="grid grid-cols-[1fr_1fr] gap-2 px-1 font-sans text-caption font-medium text-ink">
              <span>Running meter</span><span>Loaded meter</span>
            </div>
            {rows.map(row => (
              <div key={row.unit.compressor_id} className="rounded-card border border-line-subtle bg-surface-raised px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => onOpenUnit(row.unit.compressor_id)} className="focus-ring min-w-0 truncate rounded-sm text-left font-medium text-ink">
                    {row.unit.name.trim()}
                  </button>
                  <StatusBadge tone={serviceTone(row.service.kind)}>{row.service.label}</StatusBadge>
                </div>
                <div className="mt-1.5">{meterInputs(row, true)}</div>
              </div>
            ))}
            {rows.length === 0 && <p className="px-1 py-4 font-sans text-body-sm text-ink-muted">No tracked compressors to show.</p>}
          </div>
        </>
      )}
    </section>
  );
}
