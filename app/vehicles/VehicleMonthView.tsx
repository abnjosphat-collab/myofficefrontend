// app/vehicles/VehicleMonthView.tsx — one screen for a whole month of fleet
// readings: every vehicle listed, the selected day carrying odometer/engine-hour
// entry (either meter, both, or one), one Save for the changed rows, and the
// server-computed service reason per row. The same drafts and save path drive the
// phone layout. All dated maths lives in calcVehicleMonth.ts.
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

  const setDraft = (id: number, field: 'km' | 'hours', value: string) => {
    const k = keyOf(selectedDate, id);
    setDrafts(prev => {
      const existing = prev[k];
      if (existing) return { ...prev, [k]: { ...existing, [field]: value } };
      const cp = rows.find(r => r.unit.vehicle.id === id)?.checkpoints.get(selectedDate);
      const seeded: VehicleDayDraft = {
        km: cp?.km != null ? String(cp.km) : '',
        hours: cp?.hours != null ? String(cp.hours) : '',
      };
      return { ...prev, [k]: { ...seeded, [field]: value } };
    });
    setMessages(prev => { if (!prev[k]) return prev; const { [k]: _drop, ...rest } = prev; return rest; });
  };

  const entries = useMemo(
    () => rows.map(row => ({ row, date: selectedDate, draft: drafts[keyOf(selectedDate, row.unit.vehicle.id)] })),
    [rows, selectedDate, drafts],
  );
  const changes = useMemo(() => vehicleDayChanges(entries), [entries]);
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
    const submitted = new Map(changes.ready.map(r => [r.vehicle_id, r]));
    try {
      const outcomes = await saveVehicleDayBatch(selectedDate, changes.ready);
      let savedCount = 0;
      let needsAttention = 0;
      for (const outcome of outcomes) {
        const k = keyOf(selectedDate, outcome.vehicle_id);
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
      if (savedCount > 0) onSaved();
      if (needsAttention > 0) {
        toast.error(`${savedCount} saved · ${needsAttention} need${needsAttention === 1 ? 's' : ''} attention for ${dayLabel(selectedDate)}. Drafts are kept below.`);
      } else {
        toast.success(`${savedCount} reading${savedCount === 1 ? '' : 's'} saved for ${dayLabel(selectedDate)}.`);
      }
      void refetch();
    } catch {
      setMessages(prev => {
        const next = { ...prev };
        for (const id of submitted.keys()) {
          next[keyOf(selectedDate, id)] = { kind: 'unconfirmed', text: 'This save was not confirmed. Checking what was saved…' };
        }
        return next;
      });
      const fresh = await refetch();
      setMessages(prev => {
        const next = { ...prev };
        for (const id of submitted.keys()) {
          const k = keyOf(selectedDate, id);
          if (!next[k]) continue; // reconciled as saved by the refetch
          const row = fresh?.find(r => r.unit.vehicle.id === id);
          const cp = row?.checkpoints.get(selectedDate);
          const sub = submitted.get(id)!;
          const kmOk = sub.odometer_km === undefined || (cp?.km != null && Math.abs(sub.odometer_km - cp.km) < 1e-9);
          const hoursOk = sub.engine_hours === undefined || (cp?.hours != null && Math.abs(sub.engine_hours - cp.hours) < 1e-9);
          if (kmOk && hoursOk && (sub.odometer_km !== undefined || sub.engine_hours !== undefined) && cp) {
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

  const msgColor = (kind: RowMessage['kind']) =>
    kind === 'unconfirmed' ? 'var(--mo-warning)' : 'var(--mo-danger)';
  const days = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const isRetired = (row: VehicleMonthRow) => row.unit.vehicle.status === 'retired';

  const prevCaption = (row: VehicleMonthRow, meter: Meter): string => {
    const prev = row.previousBefore(selectedDate, meter);
    if (!prev) return 'No previous reading on record';
    return meter === 'km'
      ? `previous ${formatDate(parseDay(prev.date))}: ${formatKm(prev.value)} km`
      : `previous ${formatDate(parseDay(prev.date))}: ${formatHours(prev.value)}`;
  };

  const draftFor = (row: VehicleMonthRow): VehicleDayDraft => {
    const d = drafts[keyOf(selectedDate, row.unit.vehicle.id)];
    if (d) return d;
    const cp = row.checkpoints.get(selectedDate);
    return { km: cp?.km != null ? String(cp.km) : '', hours: cp?.hours != null ? String(cp.hours) : '' };
  };

  const meterInputs = (row: VehicleMonthRow, compact: boolean) => {
    const id = row.unit.vehicle.id;
    const draft = draftFor(row);
    const msg = messages[keyOf(selectedDate, id)];
    const retired = isRetired(row);
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5">
          <Input
            type="number" inputMode="decimal" step="0.1" disabled={retired}
            aria-label={`${row.unit.vehicle.fleet_number} odometer kilometres for ${selectedDate}`}
            title={`Odometer — ${prevCaption(row, 'km')}`}
            className={compact ? 'w-full min-w-0' : 'w-24'}
            value={draft.km}
            onChange={e => setDraft(id, 'km', e.target.value)}
          />
          <Input
            type="number" inputMode="decimal" step="0.1" disabled={retired}
            aria-label={`${row.unit.vehicle.fleet_number} engine hours for ${selectedDate}`}
            title={`Engine hours — ${prevCaption(row, 'hours')}`}
            className={compact ? 'w-full min-w-0' : 'w-24'}
            value={draft.hours}
            onChange={e => setDraft(id, 'hours', e.target.value)}
          />
        </div>
        {compact && (
          <p className="font-sans text-caption text-ink-muted">
            {prevCaption(row, 'km')} · {prevCaption(row, 'hours')}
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
          Editing <span className="font-medium text-ink">{dayLabel(selectedDate)}</span> — enter kilometres, engine hours, or both; Tab through the fleet, then save once.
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
              <caption className="sr-only">Vehicle readings for {monthLabel(month)}; {dayLabel(selectedDate)} is being edited</caption>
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
                      {d === selectedDate && <span className="font-sans text-caption font-medium text-ink">Km · Engine h</span>}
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
                      {days.map((d, i) => (
                        <td key={d} className="px-1 py-1 text-center tabular" style={d === selectedDate ? { background: 'var(--mo-surface)' } : undefined}>
                          {d === selectedDate ? meterInputs(row, false) : cellText(row, i)}
                        </td>
                      ))}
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
                <div className="mt-1.5">{meterInputs(row, true)}</div>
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
