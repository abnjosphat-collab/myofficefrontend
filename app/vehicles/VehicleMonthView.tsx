// app/vehicles/VehicleMonthView.tsx — one screen for a whole month of fleet
// readings: every vehicle listed against every date, any cell clickable to enter
// odometer kilometres, engine hours, or both in place, one Save for every changed
// day, and the server-computed service reason per row. The phone layout keeps the
// selected-day list on the same drafts and save path.
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, Input, StatusBadge } from '@/components/ui-system';
import { formatDate, formatMonthYear, formatWeekday } from '@/lib/format';
import { toLocalISODate, todayLocal } from '@/lib/dates';
import {
  buildVehicleMonth, daysInMonth, parseVehicleDraft, shiftMonth, vehicleDayChanges,
  type Meter, type VehicleDayDraft, type VehicleMonthRow,
} from './calcVehicleMonth';
import { STATE_LABELS, STATE_TONES, countdownText, formatHours, formatKm } from './calcVehicles';
import { loadVehicleMonth, saveVehicleDayBatch, type VehicleMonthPayload } from './useVehiclesData';

const parseDay = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
const dayLabel = (v: string) => `${formatWeekday(parseDay(v))} ${formatDate(parseDay(v))}`;
const monthLabel = (m: string) => { const [y, mo] = m.split('-').map(Number); return formatMonthYear(new Date(y, mo - 1, 1)); };
const keyOf = (date: string, id: number) => `${date}:${id}`;

type RowMessage = { kind: 'correction' | 'conflict' | 'unconfirmed'; text: string };

export interface VehicleMonthViewProps {
  /** Dashboard vehicles currently shown by the register filters. */
  vehicleIds: ReadonlySet<number>;
  onOpenVehicle: (id: number) => void;
  /** Called after any confirmed save so the register countdowns refresh once. */
  onSaved: () => void;
}

export function VehicleMonthView({ vehicleIds, onOpenVehicle, onSaved }: VehicleMonthViewProps) {
  const today = todayLocal();
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(today);
  const [payload, setPayload] = useState<VehicleMonthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, VehicleDayDraft>>({});
  const [messages, setMessages] = useState<Record<string, RowMessage>>({});
  const [saving, setSaving] = useState(false);
  const loadSeq = useRef(0);

  const load = useCallback(async (m: string) => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const data = await loadVehicleMonth(m);
      if (seq !== loadSeq.current) return;
      setPayload(data);
      setError(null);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setError(e instanceof Error ? e.message : 'Month readings could not be loaded.');
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(month); }, [load, month]);

  const rows = useMemo<VehicleMonthRow[]>(() => {
    if (!payload) return [];
    const units = payload.units.filter(u => vehicleIds.size === 0 || vehicleIds.has(u.vehicle.id));
    return buildVehicleMonth(units, month);
  }, [payload, month, vehicleIds]);

  const future = (d: string) => d > today;

  const changeMonth = (delta: number) => {
    const next = shiftMonth(month, delta);
    setMonth(next);
    setSelectedDate(today.startsWith(next) ? today : `${next}-01`);
  };
  const goToday = () => { setMonth(today.slice(0, 7)); setSelectedDate(today); };

  const [editingCell, setEditingCell] = useState<{ id: number; date: string } | null>(null);

  const setDraft = (id: number, date: string, field: 'km' | 'hours', value: string) => {
    const k = keyOf(date, id);
    setDrafts(prev => {
      const existing = prev[k];
      if (existing) return { ...prev, [k]: { ...existing, [field]: value } };
      const cp = rows.find(r => r.unit.vehicle.id === id)?.checkpoints.get(date);
      const seeded: VehicleDayDraft = {
        km: cp?.km != null ? String(cp.km) : '',
        hours: cp?.hours != null ? String(cp.hours) : '',
      };
      return { ...prev, [k]: { ...seeded, [field]: value } };
    });
    setMessages(prev => { if (!prev[k]) return prev; const { [k]: _drop, ...rest } = prev; return rest; });
  };

  // Every drafted cell across the whole month counts toward the one Save.
  const draftedEntries = useMemo(
    () => Object.entries(drafts).flatMap(([k, draft]) => {
      const [date, idStr] = k.split(':');
      const row = rows.find(r => r.unit.vehicle.id === Number(idStr));
      return row ? [{ row, date, draft }] : [];
    }),
    [rows, drafts],
  );
  const changes = useMemo(() => {
    const ready: ReturnType<typeof vehicleDayChanges>['ready'] = [];
    const invalid: ReturnType<typeof vehicleDayChanges>['invalid'] = [];
    const readyByDate = new Map<string, ReturnType<typeof vehicleDayChanges>['ready']>();
    for (const entry of draftedEntries) {
      const one = vehicleDayChanges([entry]);
      ready.push(...one.ready);
      invalid.push(...one.invalid);
      if (one.ready.length) readyByDate.set(entry.date, one.ready);
    }
    return { ready, invalid, readyByDate };
  }, [draftedEntries]);
  const readyCount = changes.ready.length;

  const refetch = useCallback(async (): Promise<VehicleMonthRow[] | null> => {
    try {
      const data = await loadVehicleMonth(month);
      setPayload(data);
      const fresh = buildVehicleMonth(
        data.units.filter(u => vehicleIds.size === 0 || vehicleIds.has(u.vehicle.id)), month);
      // A lost response: drafts whose typed meters now match the saved checkpoint were saved.
      setDrafts(prev => {
        const next = { ...prev };
        let changed = false;
        for (const [k, draft] of Object.entries(prev)) {
          const [date, idStr] = k.split(':');
          const row = fresh.find(r => r.unit.vehicle.id === Number(idStr));
          const cp = row?.checkpoints.get(date);
          const typed: Array<[Meter, string]> = [['km', draft.km], ['hours', draft.hours]];
          let allMatch = true;
          let anyTyped = false;
          for (const [meter, text] of typed) {
            const value = parseVehicleDraft(text);
            if (value === undefined) continue;
            anyTyped = true;
            const savedValue = cp ? (meter === 'km' ? cp.km : cp.hours) : null;
            if (savedValue == null || !Number.isFinite(value) || Math.abs(value - savedValue) >= 1e-9) { allMatch = false; break; }
          }
          if (anyTyped && allMatch) {
            delete next[k];
            changed = true;
            setMessages(mm => { if (!mm[k]) return mm; const { [k]: _drop, ...rest } = mm; return rest; });
          }
        }
        return changed ? next : prev;
      });
      return fresh;
    } catch { return null; }
  }, [month, vehicleIds]);

  const save = async () => {
    if (!changes.ready.length || saving) return;
    setSaving(true);
    setEditingCell(null);
    // One Save for the whole month: one bounded day batch per date that has changes.
    const byDate = [...changes.readyByDate.entries()].sort(([a], [b]) => a.localeCompare(b));
    const submitted = new Map<string, { id: number; date: string; km?: number; hours?: number }>();
    for (const [date, dayRows] of byDate) {
      for (const r of dayRows) {
        submitted.set(keyOf(date, r.vehicle_id), { id: r.vehicle_id, date, km: r.odometer_km, hours: r.engine_hours });
      }
    }
    let savedCount = 0;
    let needsAttention = 0;
    let unconfirmedDates = 0;
    for (const [date, dayRows] of byDate) {
      try {
        const outcomes = await saveVehicleDayBatch(date, dayRows);
        for (const outcome of outcomes) {
          const k = keyOf(date, outcome.vehicle_id);
          if (outcome.status === 'saved') {
            savedCount++;
            setDrafts(prev => { const { [k]: _drop, ...rest } = prev; return rest; });
            setMessages(prev => { if (!prev[k]) return prev; const { [k]: _drop, ...rest } = prev; return rest; });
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
      } catch {
        unconfirmedDates++;
        setMessages(prev => {
          const next = { ...prev };
          for (const r of dayRows) {
            next[keyOf(date, r.vehicle_id)] = { kind: 'unconfirmed', text: 'This save was not confirmed. Checking what was saved…' };
          }
          return next;
        });
      }
    }
    if (savedCount > 0) onSaved();
    const scope = byDate.length > 1 ? ` across ${byDate.length} days` : ` for ${dayLabel(byDate[0][0])}`;
    if (unconfirmedDates > 0) {
      const fresh = await refetch();
      setMessages(prev => {
        const next = { ...prev };
        for (const [k, sub] of submitted) {
          if (!next[k] || next[k].kind !== 'unconfirmed') continue; // reconciled as saved by the refetch
          const row = fresh?.find(r => r.unit.vehicle.id === sub.id);
          const cp = row?.checkpoints.get(sub.date);
          const kmOk = sub.km === undefined || (cp?.km != null && Math.abs(sub.km - cp.km) < 1e-9);
          const hoursOk = sub.hours === undefined || (cp?.hours != null && Math.abs(sub.hours - cp.hours) < 1e-9);
          if (kmOk && hoursOk && (sub.km !== undefined || sub.hours !== undefined) && cp) {
            delete next[k];
          } else {
            next[k] = { kind: 'unconfirmed', text: 'Not confirmed saved. Check the meter, then save again if needed.' };
          }
        }
        return next;
      });
      toast.error(`Some saves were not confirmed${scope}. Saved rows were reconciled; the rest kept as drafts.`);
    } else if (needsAttention > 0) {
      toast.error(`${savedCount} saved · ${needsAttention} need${needsAttention === 1 ? 's' : ''} attention${scope}. Drafts are kept on their cells.`);
      void refetch();
    } else {
      toast.success(`${savedCount} reading${savedCount === 1 ? '' : 's'} saved${scope}.`);
      void refetch();
    }
    setSaving(false);
  };

  const msgColor = (kind: RowMessage['kind']) =>
    kind === 'unconfirmed' ? 'var(--mo-warning)' : 'var(--mo-danger)';
  const days = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const isRetired = (row: VehicleMonthRow) => row.unit.vehicle.status === 'retired';

  const prevCaption = (row: VehicleMonthRow, meter: Meter, date: string): string => {
    const prev = row.previousBefore(date, meter);
    if (!prev) return 'No previous reading on record';
    return meter === 'km'
      ? `previous ${formatDate(parseDay(prev.date))}: ${formatKm(prev.value)} km`
      : `previous ${formatDate(parseDay(prev.date))}: ${formatHours(prev.value)}`;
  };

  const draftFor = (row: VehicleMonthRow, date: string): VehicleDayDraft => {
    const d = drafts[keyOf(date, row.unit.vehicle.id)];
    if (d) return d;
    const cp = row.checkpoints.get(date);
    return { km: cp?.km != null ? String(cp.km) : '', hours: cp?.hours != null ? String(cp.hours) : '' };
  };

  const meterInputs = (row: VehicleMonthRow, date: string, compact: boolean) => {
    const id = row.unit.vehicle.id;
    const draft = draftFor(row, date);
    const msg = messages[keyOf(date, id)];
    const retired = isRetired(row);
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5">
          <Input
            type="number" inputMode="decimal" step="0.1" disabled={retired}
            aria-label={`${row.unit.vehicle.fleet_number} odometer kilometres for ${date}`}
            title={`Odometer — ${prevCaption(row, 'km', date)}`}
            ref={el => { if (el && !compact && editingCell?.id === id && editingCell?.date === date) el.focus(); }}
            className={compact ? 'w-full min-w-0' : 'w-24'}
            value={draft.km}
            onChange={e => setDraft(id, date, 'km', e.target.value)}
            onBlur={() => { if (!compact) setEditingCell(null); }}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
          <Input
            type="number" inputMode="decimal" step="0.1" disabled={retired}
            aria-label={`${row.unit.vehicle.fleet_number} engine hours for ${date}`}
            title={`Engine hours — ${prevCaption(row, 'hours', date)}`}
            className={compact ? 'w-full min-w-0' : 'w-24'}
            value={draft.hours}
            onChange={e => setDraft(id, date, 'hours', e.target.value)}
            onBlur={() => { if (!compact) setEditingCell(null); }}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
        </div>
        {compact && (
          <p className="font-sans text-caption text-ink-muted">
            {prevCaption(row, 'km', date)} · {prevCaption(row, 'hours', date)}
            {retired ? ' · Retired — readings kept for history' : ''}
          </p>
        )}
        {msg && <p className="font-sans text-caption" style={{ color: msgColor(msg.kind) }} role="status">{msg.text}</p>}
      </div>
    );
  };

  const cellText = (row: VehicleMonthRow, dayIdx: number): string => {
    const kmCell = row.km.cells[dayIdx];
    const hCell = row.hours.cells[dayIdx];
    if (!kmCell && !hCell) return '—';
    const parts: string[] = [];
    if (kmCell) {
      if (kmCell.noBaseline) parts.push('km*');
      else if (kmCell.invalid) parts.push('km review');
      else parts.push(`${formatKm(kmCell.delta ?? 0)} km${kmCell.crossesBoundary ? '*' : ''}${kmCell.gapDays != null && kmCell.gapDays > 1 ? ` ·${kmCell.gapDays}d` : ''}`);
    }
    if (hCell) {
      if (hCell.noBaseline) parts.push('h*');
      else if (hCell.invalid) parts.push('h review');
      else parts.push(`${formatHours(hCell.delta ?? 0)}${hCell.crossesBoundary ? '*' : ''}${hCell.gapDays != null && hCell.gapDays > 1 ? ` ·${hCell.gapDays}d` : ''}`);
    }
    return parts.join(' ');
  };

  const totalsText = (row: VehicleMonthRow): string => {
    const kmPart = row.km.total == null ? '— km' : `${formatKm(row.km.total)} km${row.km.complete ? '' : '*'}`;
    const hPart = row.hours.total == null ? '— h' : `${formatHours(row.hours.total)}${row.hours.complete ? '' : '*'}`;
    return `${kmPart} · ${hPart}`;
  };

  const serviceCell = (row: VehicleMonthRow) => {
    const s = row.unit.service;
    const id = row.unit.vehicle.id;
    return (
      <button
        type="button" onClick={() => onOpenVehicle(id)}
        className="focus-ring flex items-center gap-2 rounded-sm text-left"
        aria-label={`${row.unit.vehicle.fleet_number} service: ${s ? countdownText(s) : 'unknown'}`}
      >
        {s ? (
          <>
            <StatusBadge tone={STATE_TONES[s.state]}>{STATE_LABELS[s.state]}</StatusBadge>
            <span className="text-caption text-ink-muted">{countdownText(s)}</span>
          </>
        ) : (
          <span className="text-caption text-ink-muted">No service plan</span>
        )}
      </button>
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
        <Button size="sm" onClick={goToday} disabled={selectedDate === today && month === today.slice(0, 7)}>Today</Button>
        <span className="font-sans text-caption text-ink-muted">
          Click any day cell to enter kilometres, engine hours, or both. One Save writes every changed day.
        </span>
        <span className="ml-auto" />
        <Button variant="primary" icon="save" pending={saving} disabled={!readyCount || saving} onClick={() => void save()}>
          Save readings{readyCount > 0 ? ` (${readyCount})` : ''}
        </Button>
      </div>

      {changes.invalid.length > 0 && (
        <p className="font-sans text-caption" style={{ color: 'var(--mo-warning)' }} role="status">
          {changes.invalid.length} row{changes.invalid.length === 1 ? '' : 's'} cannot be saved yet (check the message on the row).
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
            Day cells show kilometres and engine hours used since each meter was last read. “—” means no reading that day, 0 means the meter did not move,
            and a value marked <span className="text-ink">*</span> spans the month boundary, so its month total is incomplete.
          </p>

          <div className="hidden overflow-auto rounded-card border border-line-subtle bg-surface-raised md:block" style={{ maxHeight: '72vh' }}>
            <table className="border-collapse font-sans text-body-sm">
              <caption className="sr-only">Vehicle readings for {monthLabel(month)}; click a day cell to edit its meters</caption>
              <thead className="sticky top-0 z-10 bg-surface">
                <tr>
                  <th scope="col" className="sticky left-0 z-20 min-w-44 bg-surface px-3 py-2 text-left font-medium text-ink">Vehicle</th>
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
                  <th scope="col" className="min-w-36 px-3 py-2 text-right font-medium text-ink">Month use</th>
                  <th scope="col" className="min-w-48 px-3 py-2 text-left font-medium text-ink">Service</th>
                </tr>
                <tr aria-hidden="true">
                  <th className="sticky left-0 bg-surface px-3 pb-2 font-normal" />
                  {days.map(d => (
                    <th key={d} className="px-1 pb-2 text-center font-normal">
                      {editingCell?.date === d && <span className="font-sans text-caption font-medium text-ink">Km · Engine h</span>}
                    </th>
                  ))}
                  <th className="bg-surface" /><th className="bg-surface" />
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const id = row.unit.vehicle.id;
                  return (
                    <tr key={id} className="border-t border-line-subtle align-top">
                      <th scope="row" className="sticky left-0 bg-surface-raised px-3 py-2 text-left font-normal">
                        <button type="button" onClick={() => onOpenVehicle(id)} className="focus-ring rounded-sm text-left font-medium text-ink hover:underline">
                          {row.unit.vehicle.fleet_number}
                        </button>
                        <span className="block font-sans text-caption text-ink-muted">
                          {[row.unit.vehicle.plate, row.unit.vehicle.vehicle_type].filter(Boolean).join(' · ')}
                          {isRetired(row) ? ' · Retired' : ''}
                        </span>
                      </th>
                      {days.map((d, i) => {
                        const isEditing = editingCell?.id === id && editingCell?.date === d;
                        const cellMsg = messages[keyOf(d, id)];
                        const hasDraft = !!drafts[keyOf(d, id)] && (drafts[keyOf(d, id)]!.km.trim() !== '' || drafts[keyOf(d, id)]!.hours.trim() !== '');
                        return (
                        <td key={d} className="px-1 py-1 text-center tabular" style={isEditing ? { background: 'var(--mo-surface)' } : undefined}>
                          {isEditing ? meterInputs(row, d, false) : (
                            <button
                              type="button" disabled={future(d) || isRetired(row)}
                              aria-label={`Edit ${row.unit.vehicle.fleet_number} readings for ${dayLabel(d)}`}
                              title={isRetired(row) ? 'Retired — readings kept for history' : future(d) ? 'Future date' : `Edit ${row.unit.vehicle.fleet_number} for ${dayLabel(d)}`}
                              onClick={() => { setEditingCell({ id, date: d }); setSelectedDate(d); }}
                              className="focus-ring min-w-10 rounded-sm px-1 py-1 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {cellText(row, i) === '—' && hasDraft ? 'draft' : cellText(row, i)}
                              {cellMsg && <span className="block font-sans text-caption" style={{ color: msgColor(cellMsg.kind) }}>{cellMsg.kind === 'unconfirmed' ? 'not confirmed' : 'check'}</span>}
                            </button>
                          )}
                        </td>
                        );
                      })}
                      <td className="px-3 py-2 text-right tabular">{totalsText(row)}</td>
                      <td className="px-3 py-2">{serviceCell(row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 && <p className="px-4 py-6 font-sans text-body-sm text-ink-muted">No vehicles to show.</p>}
          </div>

          <div className="flex flex-col gap-2 md:hidden">
            <div className="flex items-center justify-between gap-2">
              <Button size="sm" icon="chevron-left" aria-label="Previous day" onClick={() => {
                const iso = toLocalISODate(new Date(parseDay(selectedDate).getTime() - 86_400_000));
                if (!iso.startsWith(month)) setMonth(iso.slice(0, 7));
                setSelectedDate(iso);
              }} />
              <span className="font-sans text-body-sm font-medium text-ink">{dayLabel(selectedDate)}</span>
              <Button size="sm" icon="chevron-right" aria-label="Next day" disabled={selectedDate >= today} onClick={() => {
                const next = toLocalISODate(new Date(parseDay(selectedDate).getTime() + 86_400_000));
                if (future(next)) return;
                if (!next.startsWith(month)) setMonth(next.slice(0, 7));
                setSelectedDate(next);
              }} />
            </div>
            <div className="grid grid-cols-[1fr_1fr] gap-2 px-1 font-sans text-caption font-medium text-ink">
              <span>Odometer (km)</span><span>Engine hours</span>
            </div>
            {rows.map(row => (
              <div key={row.unit.vehicle.id} className="rounded-card border border-line-subtle bg-surface-raised px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => onOpenVehicle(row.unit.vehicle.id)} className="focus-ring min-w-0 truncate rounded-sm text-left font-medium text-ink">
                    {row.unit.vehicle.fleet_number}
                  </button>
                  {serviceCell(row)}
                </div>
                <div className="mt-1.5">{meterInputs(row, selectedDate, true)}</div>
                <p className="mt-1 font-sans text-caption text-ink-muted">Month use: {totalsText(row)}</p>
              </div>
            ))}
            {rows.length === 0 && <p className="px-1 py-4 font-sans text-body-sm text-ink-muted">No vehicles to show.</p>}
          </div>
        </>
      )}
    </section>
  );
}
