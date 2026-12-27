// app/compressors/CompressorDrawer.tsx — one compressor up close, in the shared side drawer: where it stands,
// its status, the meter reading for the chosen day, recording a service, recent readings, and the tracking
// details (starting meter hours, removal). History loads when the drawer opens. Built on the shared Drawer for
// its focus trap, Escape and focus return; quiet sections divided by hairlines, one control per job.
'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, Disclosure, Drawer, Field, Input, Segmented, Textarea, useDismissGuard } from '@/components/ui-system';
import { calculateDailyDelta, calculateEfficiency, readingProblems } from './calcCompressors';
import { serviceLife } from './floorLogic';
import { STATUS_KEYS, STATUS_META, hours } from './meta';
import type { Compressor, PreviousReading, ReadingRow } from './types';
import { previousOf, type ReadingInput } from './useCompressorsData';
import { useResetOnOpen } from '@/lib/useResetOnOpen';
import { formatDate } from '@/lib/format';

const num = (v: string) => (v.trim() === '' ? NaN : Number(v));
const parseDay = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };

export function CompressorDrawer({ compressor, date, dateLabel, recordedToday, onClose, onLoadHistory, onSave, onStatus, onService, onUpdateTracking, onRemove }: {
  compressor: Compressor | null;
  /** The page's chosen reading date (YYYY-MM-DD). */
  date: string;
  dateLabel: string;
  recordedToday: boolean;
  onClose: () => void;
  onLoadHistory: (id: number) => Promise<ReadingRow[]>;
  onSave: (id: number, previous: PreviousReading | undefined, v: ReadingInput) => Promise<void>;
  onStatus: (id: number, status: string) => Promise<void>;
  onService: (id: number, interval: number) => Promise<void>;
  onUpdateTracking: (id: number, details: { initial_total_running: number; initial_total_loaded: number }) => Promise<void>;
  /** Ask the page to remove this compressor (it confirms first). */
  onRemove: (compressor: Compressor) => void;
}) {
  const c = compressor;
  const [rows, setRows] = useState<ReadingRow[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [running, setRunning] = useState('');
  const [loaded, setLoaded] = useState('');
  const [pressure, setPressure] = useState('');
  const [temperature, setTemperature] = useState('');
  const [notes, setNotes] = useState('');
  const [more, setMore] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [changing, setChanging] = useState(false);
  const [servicing, setServicing] = useState(false);
  const [initialRunning, setInitialRunning] = useState('');
  const [initialLoaded, setInitialLoaded] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  useResetOnOpen(c ? String(c.id) : null, () => {
    setRows(null); setHistoryFailed(false);
    setRunning(String(c?.total_running_hours ?? ''));
    setLoaded(String(c?.total_loaded_hours ?? ''));
    setPressure(''); setTemperature(''); setNotes(''); setMore(false); setTouched(false);
    setInitialRunning(String(c?.initial_total_running ?? 0));
    setInitialLoaded(String(c?.initial_total_loaded ?? 0));
  });

  // History loads for this unit only: it gives the previous reading to check against, and the recent list.
  useEffect(() => {
    if (!c) return;
    let live = true;
    onLoadHistory(c.id).then(r => { if (live) setRows(r); }).catch(() => { if (live) setHistoryFailed(true); });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- loads once per unit opened
  }, [c?.id]);

  const previous: PreviousReading | undefined = c && rows ? previousOf(rows, date, c) : undefined;
  const run = num(running); const load = num(loaded);
  const valid = Number.isFinite(run) && Number.isFinite(load);
  const problems = readingProblems(previous, run, load);
  const dayRun = valid ? calculateDailyDelta(run, previous?.total_running_hours ?? 0) : 0;
  const dayLoad = valid ? calculateDailyDelta(load, previous?.total_loaded_hours ?? 0) : 0;
  const eff = calculateEfficiency(dayRun, dayLoad);
  const blocked = rows === null || historyFailed;
  const dirty = !!c && (running !== String(c.total_running_hours ?? '') || loaded !== String(c.total_loaded_hours ?? '') || pressure !== '' || temperature !== '' || notes !== '');
  const { guardClose } = useDismissGuard({ when: dirty && !saving, message: 'The reading is not saved yet.' });
  const close = () => guardClose(onClose);
  const life = c ? serviceLife(c.total_running_hours) : null;
  const effTone = eff >= 80 ? 'var(--mo-success)' : eff >= 60 ? 'var(--mo-info)' : eff >= 40 ? 'var(--mo-warning)' : 'var(--mo-danger)';
  const recent = rows ? [...rows].reverse().slice(0, 6) : [];

  const save = async () => {
    if (!c) return;
    setTouched(true);
    if (problems.running || problems.loaded || blocked) return;
    setSaving(true);
    try {
      await onSave(c.id, previous, { running: run, loaded: load, pressure: Number(pressure) || 0, temperature: Number(temperature) || 0, notes: notes.trim() });
      toast.success(`${c.name}: reading for ${dateLabel} saved.`);
      onClose();
    } catch (e) { toast.error(`${c.name}: ${(e as Error).message}`); }
    finally { setSaving(false); }
  };

  const changeStatus = async (status: string) => {
    if (!c || status === c.status) return;
    setChanging(true);
    try { await onStatus(c.id, status); toast.success(`${c.name} is now ${STATUS_META[status]?.label.toLowerCase() ?? status}.`); }
    catch (e) { toast.error((e as Error).message); }
    finally { setChanging(false); }
  };

  const recordService = async () => {
    if (!c || !life?.next) return;
    setServicing(true);
    try { await onService(c.id, life.next); toast.success(`${c.name}: ${life.next} h service recorded.`); }
    catch (e) { toast.error((e as Error).message); }
    finally { setServicing(false); }
  };

  const saveDetails = async () => {
    if (!c) return;
    const r = num(initialRunning); const l = num(initialLoaded);
    if (!Number.isFinite(r) || !Number.isFinite(l)) { toast.error('Enter both starting meter hours.'); return; }
    setSavingDetails(true);
    try { await onUpdateTracking(c.id, { initial_total_running: r, initial_total_loaded: l }); toast.success(`${c.name}: starting meter hours saved.`); }
    catch (e) { toast.error((e as Error).message); }
    finally { setSavingDetails(false); }
  };

  return (
    <Drawer
      open={!!c}
      onOpenChange={o => { if (!o) close(); }}
      title={c?.name.trim() ?? 'Compressor'}
      description={c ? [c.equipment_code, c.model, c.location].filter(Boolean).join(' · ') || 'Compressor' : undefined}
      dismissible={!saving}
      footer={c && (
        <>
          <Button onClick={close} disabled={saving}>Close</Button>
          <Button variant="primary" pending={saving} disabled={blocked} onClick={save}>{recordedToday ? 'Update reading' : 'Save reading'}</Button>
        </>
      )}
    >
      {c && life && (
        <div className="flex flex-col gap-6">
          <section aria-label="Where it stands" className="flex flex-col gap-3">
            <dl className="grid grid-cols-3 gap-4">
              <Fact label="Running" value={hours(c.total_running_hours)} />
              <Fact label="Loaded" value={hours(c.total_loaded_hours)} />
              <Fact label="Next service" value={life.next ? `${life.hoursLeft?.toFixed(0)} h to ${life.next} h` : 'All passed'} />
            </dl>
            {life.next && (
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-subtle" role="img" aria-label={`${Math.round(life.fraction * 100)}% of the way to the ${life.next} hour service`}>
                <div className="h-full rounded-full" style={{ width: `${Math.max(3, life.fraction * 100)}%`, background: life.tone }} />
              </div>
            )}
            <p className="font-sans text-caption text-ink-muted">Status: <span className="text-ink">{STATUS_META[c.status]?.label ?? c.status}</span>{c.capacity ? <> · {c.capacity}</> : null}</p>
          </section>

          <section aria-label="Status" className="flex flex-col gap-2 border-t border-line-subtle pt-5">
            <h3 className="font-sans text-caption font-medium text-ink-muted">Status</h3>
            <Segmented<string>
              label="Compressor status"
              value={c.status}
              onValueChange={v => void changeStatus(v)}
              options={STATUS_KEYS.map(k => ({ value: k, label: STATUS_META[k].label }))}
            />
            {changing && <p className="font-sans text-caption text-ink-muted">Changing…</p>}
          </section>

          <section aria-label="Meter reading" className="flex flex-col gap-3 border-t border-line-subtle pt-5">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-sans text-caption font-medium text-ink-muted">Meter reading</h3>
              <span className="font-sans text-caption text-ink-muted">{dateLabel}{recordedToday && ' · recorded'}</span>
            </div>
            {historyFailed && <p className="font-sans text-caption" style={{ color: 'var(--mo-warning)' }}>Reading history could not be loaded, so this reading cannot be checked yet. Close and try again.</p>}
            {rows === null && !historyFailed && <p className="font-sans text-caption text-ink-muted">Loading previous reading…</p>}
            <div className="grid grid-cols-2 gap-3">
              <MeterField label="Running hours" value={running} onChange={setRunning} previous={rows === null ? '…' : `Previous ${hours(previous?.total_running_hours)}`} error={touched ? problems.running : undefined} delta={valid ? dayRun : null} onEnter={save} />
              <MeterField label="Loaded hours" value={loaded} onChange={setLoaded} previous={rows === null ? '…' : `Previous ${hours(previous?.total_loaded_hours)}`} error={touched ? problems.loaded : undefined} delta={valid ? dayLoad : null} onEnter={save} />
            </div>
            {valid && dayRun > 0 && (
              <p className="font-sans text-body-sm text-ink-muted">
                This day: <span className="tabular text-ink">{dayRun.toFixed(1)} h</span> running, <span className="tabular text-ink">{dayLoad.toFixed(1)} h</span> loaded · <span className="tabular font-medium" style={{ color: effTone }}>{eff}%</span> loaded
              </p>
            )}
            <Disclosure open={more} onOpenChange={setMore} label="Pressure, temperature and notes">
              <div className="flex flex-col gap-3 pb-1">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Pressure" optional><Input type="number" inputMode="decimal" value={pressure} onChange={e => setPressure(e.target.value)} placeholder="bar" /></Field>
                  <Field label="Temperature" optional><Input type="number" inputMode="decimal" value={temperature} onChange={e => setTemperature(e.target.value)} placeholder="°C" /></Field>
                </div>
                <Field label="Notes" optional><Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Anything the next shift should know" /></Field>
              </div>
            </Disclosure>
          </section>

          <section aria-label="Service" className="flex flex-col gap-2 border-t border-line-subtle pt-5">
            <h3 className="font-sans text-caption font-medium text-ink-muted">Service</h3>
            {life.next ? (
              <>
                <p className="font-sans text-body-sm text-ink-muted">The {life.next} h service is due in {life.hoursLeft?.toFixed(0)} h. Recording it stamps today at the current meter reading ({hours(c.total_running_hours)}).</p>
                <div><Button icon="check" pending={servicing} onClick={recordService}>Record {life.next} h service</Button></div>
              </>
            ) : (
              <p className="font-sans text-body-sm text-ink-muted">Every planned service interval has passed.</p>
            )}
          </section>

          <section aria-label="Recent readings" className="flex flex-col gap-2 border-t border-line-subtle pt-5">
            <h3 className="font-sans text-caption font-medium text-ink-muted">Recent readings</h3>
            {historyFailed ? <p className="font-sans text-caption text-ink-muted">History unavailable.</p>
              : rows === null ? <p className="font-sans text-caption text-ink-muted">Loading…</p>
              : recent.length === 0 ? <p className="font-sans text-caption text-ink-muted">No readings saved yet.</p>
              : (
                <ul className="divide-y divide-line-subtle">
                  {recent.map((r, i) => (
                    <li key={`${r.date}-${i}`} className="flex items-baseline justify-between gap-3 py-1.5 font-sans text-body-sm">
                      <span className="text-ink">{formatDate(parseDay(r.date))}</span>
                      <span className="tabular text-ink-muted">{hours(r.total_running_hours)} run · {hours(r.total_loaded_hours)} loaded</span>
                    </li>
                  ))}
                </ul>
              )}
          </section>

          <section aria-label="Tracking details" className="border-t border-line-subtle pt-5">
            <Disclosure open={detailsOpen} onOpenChange={setDetailsOpen} label="Tracking details and removal">
              <div className="flex flex-col gap-3 pb-1">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Starting running hours" description="Used until the first reading"><Input type="number" inputMode="decimal" step="0.1" value={initialRunning} onChange={e => setInitialRunning(e.target.value)} /></Field>
                  <Field label="Starting loaded hours" description="Used until the first reading"><Input type="number" inputMode="decimal" step="0.1" value={initialLoaded} onChange={e => setInitialLoaded(e.target.value)} /></Field>
                </div>
                <div><Button size="sm" pending={savingDetails} onClick={saveDetails}>Save starting hours</Button></div>
                <p className="font-sans text-caption text-ink-muted">Removing stops tracking this compressor. The unit stays in the Equipment register, and its readings history stays saved.</p>
                <div>
                  <Button variant="danger" icon="delete" size="sm" onClick={() => onRemove(c)}>Remove from tracking</Button>
                </div>
              </div>
            </Disclosure>
          </section>
        </div>
      )}
    </Drawer>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-sans text-caption text-ink-muted">{label}</dt>
      <dd className="mt-0.5 truncate font-sans text-body-sm font-medium leading-tight text-ink">{value}</dd>
    </div>
  );
}

function MeterField({ label, value, onChange, previous, error, delta, onEnter }: {
  label: string; value: string; onChange: (v: string) => void; previous: string; error?: string; delta: number | null; onEnter?: () => void;
}) {
  return (
    <Field label={label} error={error} description={previous}>
      <div className="relative">
        <Input type="number" inputMode="decimal" step="0.1" value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') onEnter?.(); }} className="pr-16 text-base" />
        {delta != null && delta > 0 && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-sans text-caption tabular" style={{ color: 'var(--mo-success)' }}>+{delta.toFixed(1)}</span>}
      </div>
    </Field>
  );
}
