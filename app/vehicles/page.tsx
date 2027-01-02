// app/vehicles/page.tsx — Vehicles (Experimental): fleet register + service countdowns.
// One screen, pattern R: tiles are the service-state filters, cards carry both
// countdown bars in words, and the three jobs (add vehicle, record reading, record
// service) are one tap from any card. Detail opens as a read dialog with history.
'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import {
  Button, DataRegion, Dialog, EmptyState, Fact, FactList, FactSection, Field, FormDialog, IconButton, Input, MetricGrid, MetricTile,
  MotionList, MotionListItem, PageHeader, RecordCard, SearchField, Segmented, Select, StatusBadge, Textarea, Toolbar,
  UpdatedCaption, deriveDataStatus, isTransientStatus, useConfirm,
} from '@/components/ui-system';
import { getAllPages } from '@/lib/paged';
import { todayLocal } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';
import {
  STATE_LABELS, STATE_TONES, barPct, countdownText, expiryText, expiryTone, formatHours, formatKm,
} from './calcVehicles';
import type { ServicePlan, ServiceState, Vehicle, VehicleForm, VehicleReading, VehicleService } from './types';
import { VehicleMonthView } from './VehicleMonthView';
import {
  createReading, createService, createVehicle, deleteVehicle, getReadings, getServicePlans, getServices,
  updateVehicle, upsertServicePlan, useVehiclesData,
} from './useVehiclesData';

const VEHICLE_TYPES = ['Open truck', 'Light vehicle', 'Bus', 'Minibus', 'Ore truck'];
const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'workshop', label: 'In workshop' },
  { value: 'retired', label: 'Retired' },
];
const ALL = '__all__';
const emptyForm = (): VehicleForm => ({
  fleet_number: '', plate: '', make_model: '', vehicle_type: 'Light vehicle', department: 'Engineering',
  driver_id: '', status: 'active', licence_expiry: '', roadworthy_expiry: '', notes: '',
});
const todayIso = () => todayLocal();

const STATE_ICONS: Partial<Record<ServiceState, 'warning' | 'due-soon' | 'active'>> = {
  due: 'warning', soon: 'due-soon', ok: 'active',
};

function StateBadge({ state }: { state: ServiceState }) {
  return (
    <StatusBadge tone={STATE_TONES[state]} icon={STATE_ICONS[state]}>{STATE_LABELS[state]}</StatusBadge>
  );
}

function CountdownBar({ label, pct, value }: { label: string; pct: number | null | undefined; value: string }) {
  if (pct === null || pct === undefined) return null;
  const fill = barPct(pct);
  const tone = fill <= 0 ? 'bg-danger' : fill <= 10 ? 'bg-warning' : 'bg-success';
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-sans text-caption text-ink-muted">{label}</span>
        <span className="font-sans text-caption tabular text-ink">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line-subtle" role="img" aria-label={`${label}: ${value}`}>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${fill}%` }} />
      </div>
    </div>
  );
}

function ExpiryBadge({ label, days }: { label: string; days: number | null | undefined }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="text-ink-muted">{label}:</span>
      <StatusBadge tone={expiryTone(days)}>{expiryText(days)}</StatusBadge>
    </span>
  );
}

// ─── Vehicle add/edit ─────────────────────────────────────────────────────────

function VehicleDialog({ vehicle, open, onOpenChange, onSaved }: {
  vehicle?: Vehicle; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void;
}) {
  const [form, setForm] = useState<VehicleForm>(emptyForm);
  const [touched, setTouched] = useState(false);
  const [drivers, setDrivers] = useState<Array<{ id: number; full_name: string }>>([]);
  const [driversError, setDriversError] = useState<string | null>(null);
  const [driversRetry, setDriversRetry] = useState(0);
  useResetOnOpen(dialogKey(open, vehicle?.id), () => {
    setTouched(false);
    setForm(vehicle ? {
      fleet_number: vehicle.fleet_number, plate: vehicle.plate || '', make_model: vehicle.make_model || '',
      vehicle_type: vehicle.vehicle_type, department: vehicle.department || '', driver_id: vehicle.driver_id ? String(vehicle.driver_id) : '',
      status: vehicle.status, licence_expiry: vehicle.licence_expiry?.slice(0, 10) || '',
      roadworthy_expiry: vehicle.roadworthy_expiry?.slice(0, 10) || '', notes: vehicle.notes || '',
    } : emptyForm());
  });
  useEffect(() => {
    if (!open) return;
    getAllPages<{ id: number; full_name: string }>('/api/drivers')
      .then(rows => { setDrivers(rows); setDriversError(null); })
      .catch(e => { setDrivers([]); setDriversError((e as Error).message); });
  }, [open, driversRetry]);
  const set = <K extends keyof VehicleForm>(k: K, v: VehicleForm[K]) => setForm(p => ({ ...p, [k]: v }));
  const typeOptions = [...new Set([...VEHICLE_TYPES, ...(vehicle ? [vehicle.vehicle_type] : [])])];

  const submit = async () => {
    setTouched(true);
    if (!form.fleet_number.trim()) return false;
    const payload = {
      fleet_number: form.fleet_number.trim(), plate: form.plate.trim() || null,
      make_model: form.make_model.trim() || null, vehicle_type: form.vehicle_type,
      department: form.department.trim() || null, driver_id: form.driver_id ? Number(form.driver_id) : null,
      status: form.status, licence_expiry: form.licence_expiry || null,
      roadworthy_expiry: form.roadworthy_expiry || null, notes: form.notes.trim() || null,
    };
    if (vehicle) await updateVehicle(vehicle.id, payload); else await createVehicle(payload);
    toast.success(vehicle ? 'Vehicle updated.' : 'Vehicle added.');
    onSaved();
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title={vehicle ? `Edit ${vehicle.fleet_number}` : 'Add vehicle'}
      description="Fleet number and type are required. Everything else can be filled in later."
      submitLabel={vehicle ? 'Save changes' : 'Add vehicle'} onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Fleet number" required error={touched && !form.fleet_number.trim() ? 'Enter the fleet number, for example P09.' : undefined}>
          <Input value={form.fleet_number} onChange={e => set('fleet_number', e.target.value)} placeholder="P09" />
        </Field>
        <Field label="Vehicle type" required>
          <Select aria-label="Vehicle type" value={form.vehicle_type} onValueChange={v => set('vehicle_type', v)}
            options={typeOptions.map(t => ({ value: t, label: t }))} />
        </Field>
        <Field label="Registration plate" optional><Input value={form.plate} onChange={e => set('plate', e.target.value)} placeholder="For example, AFD 1234" /></Field>
        <Field label="Make and model" optional><Input value={form.make_model} onChange={e => set('make_model', e.target.value)} placeholder="For example, Isuzu D-Max" /></Field>
        <Field label="Department" optional><Input value={form.department} onChange={e => set('department', e.target.value)} placeholder="Engineering" /></Field>
        <Field label="Assigned driver" optional error={driversError ? `Drivers could not be loaded (${driversError}).` : undefined}>
          <Select aria-label="Assigned driver" value={form.driver_id || ALL} onValueChange={v => set('driver_id', v === ALL ? '' : v)}
            options={[{ value: ALL, label: 'No driver assigned' }, ...drivers.map(d => ({ value: String(d.id), label: d.full_name }))]} />
          {driversError ? <button type="button" onClick={() => setDriversRetry(n => n + 1)} className="focus-ring mt-1 font-sans text-body-sm font-medium text-ink underline underline-offset-2">Try again</button> : null}
        </Field>
        <Field label="Status"><Select aria-label="Status" value={form.status} onValueChange={v => set('status', v)} options={STATUS_OPTIONS} /></Field>
        <div />
        <Field label="Licence disc expiry" optional><Input type="date" value={form.licence_expiry} onChange={e => set('licence_expiry', e.target.value)} /></Field>
        <Field label="Roadworthy expiry" optional><Input type="date" value={form.roadworthy_expiry} onChange={e => set('roadworthy_expiry', e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Notes" optional><Textarea rows={2} value={form.notes} onChange={e => set('notes', e.target.value)} /></Field></div>
      </div>
    </FormDialog>
  );
}

// ─── Reading / service capture ────────────────────────────────────────────────

function ReadingDialog({ vehicle, open, onOpenChange, onSaved }: {
  vehicle: Vehicle | null; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void;
}) {
  const [date, setDate] = useState(todayIso());
  const [km, setKm] = useState('');
  const [hours, setHours] = useState('');
  const [by, setBy] = useState('');
  const [touched, setTouched] = useState(false);
  useResetOnOpen(dialogKey(open, vehicle?.id), () => {
    setDate(todayIso()); setKm(''); setHours(''); setBy(''); setTouched(false);
  });
  const submit = async () => {
    setTouched(true);
    if (!vehicle || (!km.trim() && !hours.trim())) return false;
    await createReading(vehicle.id, {
      reading_date: date,
      odometer_km: km.trim() ? Number(km) : null,
      engine_hours: hours.trim() ? Number(hours) : null,
      recorded_by: by.trim() || null,
    });
    toast.success(`Reading recorded for ${vehicle.fleet_number}.`);
    onSaved();
  };
  return (
    <FormDialog open={open && !!vehicle} onOpenChange={onOpenChange} title={vehicle ? `Record reading — ${vehicle.fleet_number}` : 'Record reading'}
      description="Enter the odometer kilometres, the engine hours, or both."
      submitLabel="Record reading" onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Reading date" required><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="Recorded by" optional><Input value={by} onChange={e => setBy(e.target.value)} placeholder="Your name" /></Field>
        <Field label="Odometer (km)" error={touched && !km.trim() && !hours.trim() ? 'Enter kilometres, hours, or both.' : undefined}>
          <Input inputMode="decimal" value={km} onChange={e => setKm(e.target.value)} placeholder="For example, 45210" />
        </Field>
        <Field label="Engine hours"><Input inputMode="decimal" value={hours} onChange={e => setHours(e.target.value)} placeholder="For example, 3210" /></Field>
      </div>
    </FormDialog>
  );
}

function ServiceDialog({ vehicle, open, onOpenChange, onSaved }: {
  vehicle: Vehicle | null; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void;
}) {
  const [date, setDate] = useState(todayIso());
  const [km, setKm] = useState('');
  const [hours, setHours] = useState('');
  const [desc, setDesc] = useState('');
  useResetOnOpen(dialogKey(open, vehicle?.id), () => {
    setDate(todayIso());
    setKm(vehicle?.service?.current_km != null ? String(vehicle.service.current_km) : '');
    setHours(vehicle?.service?.current_hours != null ? String(vehicle.service.current_hours) : '');
    setDesc('');
  });
  const submit = async () => {
    if (!vehicle) return false;
    await createService(vehicle.id, {
      service_date: date,
      odometer_km: km.trim() ? Number(km) : null,
      engine_hours: hours.trim() ? Number(hours) : null,
      description: desc.trim() || null,
    });
    toast.success(`Service recorded for ${vehicle.fleet_number}. The countdown has restarted.`);
    onSaved();
  };
  return (
    <FormDialog open={open && !!vehicle} onOpenChange={onOpenChange} title={vehicle ? `Record service — ${vehicle.fleet_number}` : 'Record service'}
      description="The countdown restarts from the kilometres and hours at this service."
      submitLabel="Record service" onSubmit={submit}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Service date" required><Input type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
        <Field label="Odometer at service (km)" optional><Input inputMode="decimal" value={km} onChange={e => setKm(e.target.value)} /></Field>
        <Field label="Engine hours at service" optional><Input inputMode="decimal" value={hours} onChange={e => setHours(e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="What was done" optional><Textarea rows={2} value={desc} onChange={e => setDesc(e.target.value)} placeholder="For example, 10,000 km service: oil, filters, brakes" /></Field></div>
      </div>
    </FormDialog>
  );
}

// ─── Service intervals (per vehicle type) ─────────────────────────────────────

function PlansDialog({ open, onOpenChange, onSaved }: {
  open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void;
}) {
  const [plans, setPlans] = useState<ServicePlan[]>([]);
  const [draft, setDraft] = useState<Record<string, { km: string; hours: string; months: string }>>({});
  const [loadError, setLoadError] = useState('');
  useResetOnOpen(dialogKey(open, 'plans'), () => {
    setLoadError('');
    getServicePlans()
      .then(rows => {
        setPlans(rows);
        setDraft(Object.fromEntries(rows.map(p => [p.vehicle_type, {
          km: p.service_km_interval != null ? String(p.service_km_interval) : '',
          hours: p.service_hours_interval != null ? String(p.service_hours_interval) : '',
          months: p.service_months_interval != null ? String(p.service_months_interval) : '',
        }])));
      })
      .catch(e => setLoadError((e as Error).message));
  });
  const submit = async () => {
    for (const type of VEHICLE_TYPES) {
      const d = draft[type];
      if (!d) continue;
      await upsertServicePlan(type, {
        service_km_interval: d.km.trim() ? Number(d.km) : null,
        service_hours_interval: d.hours.trim() ? Number(d.hours) : null,
        service_months_interval: d.months.trim() ? Number(d.months) : null,
      });
    }
    toast.success('Service intervals saved.');
    onSaved();
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} title="Service intervals"
      description="A vehicle is due when any one limit runs out: kilometres, engine hours, or months since its last service."
      submitLabel="Save intervals" onSubmit={submit}>
      {loadError ? <p className="font-sans text-body text-danger">The intervals could not be loaded: {loadError}</p> : (
        <div className="flex flex-col gap-4">
          {VEHICLE_TYPES.map(type => (
            <fieldset key={type} className="rounded-control border border-line-subtle p-3">
              <legend className="px-1 font-sans text-label font-medium text-ink">{type}</legend>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Every (km)"><Input inputMode="decimal" value={draft[type]?.km ?? ''} onChange={e => setDraft(p => ({ ...p, [type]: { ...p[type], km: e.target.value } }))} placeholder="10,000" /></Field>
                <Field label="Every (hours)"><Input inputMode="decimal" value={draft[type]?.hours ?? ''} onChange={e => setDraft(p => ({ ...p, [type]: { ...p[type], hours: e.target.value } }))} placeholder="500" /></Field>
                <Field label="Every (months)"><Input inputMode="numeric" value={draft[type]?.months ?? ''} onChange={e => setDraft(p => ({ ...p, [type]: { ...p[type], months: e.target.value } }))} placeholder="6" /></Field>
              </div>
            </fieldset>
          ))}
          {plans.length === 0 && !loadError && <p className="font-sans text-caption text-ink-muted">No intervals yet — set them here and every countdown starts.</p>}
        </div>
      )}
    </FormDialog>
  );
}

// ─── Vehicle detail (read dialog with history) ────────────────────────────────

function DetailDialog({ vehicle, open, onOpenChange, onReading, onService, onEdit }: {
  vehicle: Vehicle | null; open: boolean; onOpenChange: (open: boolean) => void;
  onReading: (v: Vehicle) => void; onService: (v: Vehicle) => void; onEdit: (v: Vehicle) => void;
}) {
  const [history, setHistory] = useState<{ id: number; readings: VehicleReading[]; services: VehicleService[]; readingsError: string | null; servicesError: string | null } | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  useEffect(() => {
    if (!open || !vehicle) return;
    const id = vehicle.id;
    const load = async <T,>(run: Promise<T[]>): Promise<{ rows: T[]; error: string | null }> => {
      try { return { rows: await run, error: null }; }
      catch (e) { return { rows: [], error: (e as Error).message }; }
    };
    Promise.all([load(getReadings(id)), load(getServices(id))]).then(([r, s]) => setHistory({
      id, readings: r.rows, services: s.rows, readingsError: r.error, servicesError: s.error,
    }));
  }, [open, vehicle, detailRetry]);
  const readings = history && vehicle && history.id === vehicle.id ? history.readings : null;
  const services = history && vehicle && history.id === vehicle.id ? history.services : null;
  const readingsError = history && vehicle && history.id === vehicle.id ? history.readingsError : null;
  const servicesError = history && vehicle && history.id === vehicle.id ? history.servicesError : null;
  if (!vehicle) return null;
  const s = vehicle.service;
  const facts: Array<[string, string]> = [
    ['Type', vehicle.vehicle_type],
    ['Plate', vehicle.plate || 'Not set'],
    ['Make/model', vehicle.make_model || 'Not set'],
    ['Department', vehicle.department || 'Not set'],
    ['Status', STATUS_OPTIONS.find(o => o.value === vehicle.status)?.label ?? vehicle.status],
    ['Odometer', s?.current_km != null ? `${formatKm(s.current_km)} km` : 'No reading yet'],
    ['Engine hours', s?.current_hours != null ? formatHours(s.current_hours) : 'No reading yet'],
    ['Service state', s ? STATE_LABELS[s.state] : '—'],
    ['Countdown', s ? countdownText(s) : '—'],
    ...(s && !s.service_recorded ? [['Last service', 'None recorded'] as [string, string]] : []),
    ...(vehicle.notes ? [['Notes', vehicle.notes] as [string, string]] : []),
  ];
  return (
    <Dialog placement="right" size="lg" open={open} onOpenChange={onOpenChange} title={`${vehicle.fleet_number} — ${vehicle.vehicle_type}`}
      description={vehicle.plate ? `Plate ${vehicle.plate}` : 'Fleet vehicle'}
      footer={(
        <>
          <Button variant="ghost" onClick={() => onEdit(vehicle)}>Edit vehicle</Button>
          <Button variant="secondary" asChild>
            <Link href={`/equipment/checklists?vehicle=${vehicle.id}`}>Today&apos;s inspection</Link>
          </Button>
          <Button variant="secondary" onClick={() => onService(vehicle)}>Record service</Button>
          <Button variant="primary" onClick={() => onReading(vehicle)}>Record reading</Button>
        </>
      )}>
      <div className="flex flex-col gap-5">
        <FactSection title="Vehicle">
          <FactList layout="rows">
            {facts.map(([k, v]) => <Fact key={k} label={k} wide={k === 'Notes'}>{v}</Fact>)}
          </FactList>
        </FactSection>
        {readingsError || servicesError ? (
          <button type="button" onClick={() => setDetailRetry(n => n + 1)} className="focus-ring font-sans text-body-sm font-medium text-ink underline underline-offset-2">Try again</button>
        ) : null}
        <FactSection title="Readings">
          {readings === null ? <p className="mt-2 font-sans text-body-sm text-ink-muted">Loading readings…</p>
            : readingsError ? <p className="mt-2 font-sans text-body-sm text-ink-muted">Readings could not be loaded ({readingsError}).</p>
            : readings.length === 0 ? <p className="mt-2 font-sans text-body-sm text-ink-muted">No readings yet. Record the current kilometres and hours.</p>
            : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {readings.slice(0, 8).map(r => (
                  <li key={r.id} className="flex items-baseline justify-between gap-2 font-sans text-body-sm tabular text-ink">
                    <span>{formatDate(r.reading_date)}</span>
                    <span className="text-ink-muted">{r.odometer_km != null ? `${formatKm(r.odometer_km)} km` : ''}{r.odometer_km != null && r.engine_hours != null ? ' · ' : ''}{r.engine_hours != null ? formatHours(r.engine_hours) : ''}</span>
                  </li>
                ))}
              </ul>
            )}
        </FactSection>
        <FactSection title="Services">
          {services === null ? <p className="mt-2 font-sans text-body-sm text-ink-muted">Loading services…</p>
            : servicesError ? <p className="mt-2 font-sans text-body-sm text-ink-muted">Services could not be loaded ({servicesError}).</p>
            : services.length === 0 ? <p className="mt-2 font-sans text-body-sm text-ink-muted">No services recorded yet.</p>
            : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {services.slice(0, 8).map(sv => (
                  <li key={sv.id} className="font-sans text-body-sm text-ink">
                    <span className="tabular">{formatDate(sv.service_date)}</span>
                    {sv.odometer_km != null ? <span className="tabular text-ink-muted"> · {formatKm(sv.odometer_km)} km</span> : null}
                    {sv.description ? <span className="block text-ink-muted">{sv.description}</span> : null}
                  </li>
                ))}
              </ul>
            )}
        </FactSection>
      </div>
    </Dialog>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

type StateFilter = 'all' | ServiceState;

function VehiclesContent() {
  const confirm = useConfirm();
  const { vehicles, loading, loaded, error, errorStatus, updatedAt, loadData } = useVehiclesData();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [editing, setEditing] = useState<Vehicle | undefined>();
  const [vehicleOpen, setVehicleOpen] = useState(false);
  const [readingFor, setReadingFor] = useState<Vehicle | null>(null);
  const [serviceFor, setServiceFor] = useState<Vehicle | null>(null);
  const [detailFor, setDetailFor] = useState<Vehicle | null>(null);
  const [plansOpen, setPlansOpen] = useState(false);
  const [surface, setSurface] = useState<'register' | 'month'>('register');

  const active = useMemo(() => vehicles.filter(v => v.status !== 'retired'), [vehicles]);
  const types = useMemo(() => [...new Set(vehicles.map(v => v.vehicle_type))].sort(), [vehicles]);
  const counts = useMemo(() => ({
    all: active.length,
    due: active.filter(v => v.service?.state === 'due').length,
    soon: active.filter(v => v.service?.state === 'soon').length,
    noReading: active.filter(v => v.service?.state === 'no_reading' || v.service?.state === 'no_plan').length,
  }), [active]);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return active
      .filter(v => stateFilter === 'all' || v.service?.state === stateFilter
        || (stateFilter === 'no_reading' && v.service?.state === 'no_plan'))
      .filter(v => typeFilter === ALL || v.vehicle_type === typeFilter)
      .filter(v => statusFilter === ALL || v.status === statusFilter)
      .filter(v => !s || v.fleet_number.toLowerCase().includes(s) || (v.plate || '').toLowerCase().includes(s)
        || (v.make_model || '').toLowerCase().includes(s) || v.vehicle_type.toLowerCase().includes(s));
  }, [active, search, typeFilter, statusFilter, stateFilter]);

  const status = deriveDataStatus({ loaded, loading, error, errorStatus, count: filtered.length, transient: isTransientStatus(errorStatus) });
  const pending = loading && !loaded;
  const unavailable = !loaded && !loading;
  const hasFilters = !!search || typeFilter !== ALL || statusFilter !== ALL || stateFilter !== 'all';
  const listCalm = JSON.stringify([search, typeFilter, statusFilter, stateFilter]);

  const refresh = async () => { await loadData(); };
  const openEditor = (v?: Vehicle) => { setEditing(v); setVehicleOpen(true); };
  const remove = async (v: Vehicle) => {
    if (!await confirm({ title: `Remove ${v.fleet_number}?`, message: 'The vehicle and its readings and services are deleted. This cannot be undone.', confirmLabel: 'Remove', destructive: true })) return;
    try { await deleteVehicle(v.id); toast.success(`${v.fleet_number} removed.`); await loadData(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const tile = (key: StateFilter, label: string, value: number, tone: 'default' | 'warning' | 'danger' | 'success') => (
    <MetricTile compact label={label} value={value} tone={tone} loading={pending} unavailable={unavailable}
      selected={stateFilter === key} onClick={() => setStateFilter(prev => (prev === key ? 'all' : key))} />
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Vehicles"
        description="Fleet register and service countdowns."
        actions={(
          <>
            <Segmented<string> label="Vehicles surface" value={surface} onValueChange={v => setSurface(v === 'month' ? 'month' : 'register')}
              options={[{ value: 'register', label: 'Register' }, { value: 'month', label: 'Month' }]} />
            <Button variant="secondary" onClick={() => setPlansOpen(true)}>Service intervals</Button>
            <Button variant="primary" icon="plus" onClick={() => openEditor()}>Add vehicle</Button>
          </>
        )}
      />

      {surface === 'register' && (
      <MetricGrid compact>
        {tile('all', 'Vehicles', counts.all, 'default')}
        {tile('due', 'Service due', counts.due, 'danger')}
        {tile('soon', 'Due soon', counts.soon, 'warning')}
        {tile('no_reading', 'No reading yet', counts.noReading, 'default')}
      </MetricGrid>
      )}

      <Toolbar filtered={hasFilters}>
        <SearchField value={search} onValueChange={setSearch} placeholder="Search fleet number, plate or type" wrapperClassName="min-w-56 max-w-md flex-1" />
        {types.length > 0 && <Select className="w-48" aria-label="Filter by type" value={typeFilter} onValueChange={setTypeFilter} options={[{ value: ALL, label: 'All types' }, ...types.map(t => ({ value: t, label: t }))]} />}
        <Select className="w-44" aria-label="Filter by status" value={statusFilter} onValueChange={setStatusFilter}
          options={[{ value: ALL, label: 'All statuses' }, ...STATUS_OPTIONS.map(o => ({ value: o.value, label: o.label }))]} />
      </Toolbar>

      {surface === 'month' ? (
        <VehicleMonthView
          vehicleIds={new Set(filtered.map(v => v.id))}
          onOpenVehicle={id => { const v = vehicles.find(x => x.id === id); if (v) setDetailFor(v); }}
          onSaved={() => void refresh()}
        />
      ) : (
      <DataRegion
        status={status}
        subject="vehicles"
        error={error}
        onRetry={() => loadData()}
        empty={hasFilters
          ? <EmptyState icon="search" title="No vehicles match" description="Try a different search or filter." action={<Button onClick={() => { setSearch(''); setTypeFilter(ALL); setStatusFilter(ALL); setStateFilter('all'); }}>Clear filters</Button>} />
          : <EmptyState icon="drivers" title="No vehicles yet" description="Add the first fleet vehicle to start the register and its service countdown." action={<Button variant="primary" icon="plus" onClick={() => openEditor()}>Add vehicle</Button>} />}
      >
        <p className="font-sans text-caption text-ink-muted">
          {filtered.length} {filtered.length === 1 ? 'vehicle' : 'vehicles'}{filtered.length !== active.length ? ` of ${active.length}` : ''}
          <UpdatedCaption at={updatedAt} />
        </p>
        <MotionList calmKey={listCalm} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map(v => {
            const s = v.service;
            return (
              <MotionListItem key={v.id}>
                <RecordCard
                  eyebrow={v.vehicle_type}
                  title={v.fleet_number}
                  subtitle={v.plate || v.make_model || undefined}
                  status={s ? <StateBadge state={s.state} /> : undefined}
                  facts={[
                    { label: 'Odometer', value: <span className="tabular">{s?.current_km != null ? `${formatKm(s.current_km)} km` : 'No reading yet'}</span> },
                    { label: 'Engine hours', value: <span className="tabular">{s?.current_hours != null ? formatHours(s.current_hours) : 'No reading yet'}</span> },
                    {
                      label: 'Next service',
                      value: s ? (
                        <span className="flex flex-col gap-2">
                          <span className="font-medium text-ink">{countdownText(s)}</span>
                          <CountdownBar label="Kilometres left" pct={s.km_pct_left} value={s.km_left !== null ? `${formatKm(s.km_left)} km` : '—'} />
                          <CountdownBar label="Hours left" pct={s.hours_pct_left} value={s.hours_left !== null ? formatHours(s.hours_left) : '—'} />
                          {s.days_left !== null ? <span className="text-caption text-ink-muted">{s.days_left >= 0 ? `${s.days_left} days left on the calendar limit` : `${-s.days_left} days past the calendar limit`}</span> : null}
                          {s.service_recorded === false && s.state !== 'no_reading' ? <span className="text-caption text-ink-muted">No service recorded yet — counting from new</span> : null}
                        </span>
                      ) : '—',
                    },
                    { label: 'Licence disc', value: <ExpiryBadge label="Disc" days={s?.licence_days} /> },
                    { label: 'Roadworthy', value: <ExpiryBadge label="Roadworthy" days={s?.roadworthy_days} /> },
                  ]}
                  action={(
                    <span className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="primary" onClick={() => setReadingFor(v)}>Record reading</Button>
                      <Button size="sm" variant="ghost" onClick={() => setServiceFor(v)}>Record service</Button>
                      <IconButton icon="delete" variant="danger" size="sm" label={`Remove ${v.fleet_number}`} onClick={() => remove(v)} />
                    </span>
                  )}
                  onOpen={() => setDetailFor(v)}
                  openLabel={`Open ${v.fleet_number}`}
                />
              </MotionListItem>
            );
          })}
        </MotionList>
      </DataRegion>
      )}

      <VehicleDialog vehicle={editing} open={vehicleOpen} onOpenChange={setVehicleOpen} onSaved={() => { setVehicleOpen(false); void refresh(); }} />
      <ReadingDialog vehicle={readingFor} open={!!readingFor} onOpenChange={o => { if (!o) setReadingFor(null); }} onSaved={() => { setReadingFor(null); setDetailFor(null); void refresh(); }} />
      <ServiceDialog vehicle={serviceFor} open={!!serviceFor} onOpenChange={o => { if (!o) setServiceFor(null); }} onSaved={() => { setServiceFor(null); setDetailFor(null); void refresh(); }} />
      <DetailDialog vehicle={detailFor} open={!!detailFor} onOpenChange={o => { if (!o) setDetailFor(null); }}
        onReading={v => setReadingFor(v)} onService={v => setServiceFor(v)} onEdit={v => openEditor(v)} />
      <PlansDialog open={plansOpen} onOpenChange={setPlansOpen} onSaved={() => { setPlansOpen(false); void refresh(); }} />
    </div>
  );
}

export default function VehiclesPage() {
  return <AppShell migrated><VehiclesContent /></AppShell>;
}

