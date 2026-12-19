// app/equipment/checklists/page.tsx — Machine checklists (Experimental B2).
// Three views only: Today (pick a machine type, fill what is outstanding),
// History (submitted sheets), Defects (flat supervisor list). The fill form is
// phone-first; see FillChecklist.tsx.
'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import {
  Button, DataRegion, Dialog, EmptyState, MetricGrid, MetricTile, MotionList, MotionListItem, Notice, PageHeader,
  RecordCard, Segmented, Select, StatusBadge, Tag, UpdatedCaption, deriveDataStatus, isTransientStatus,
} from '@/components/ui-system';
import { api } from '@/lib/apiClient';
import { todayLocal } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { useApiList } from '@/lib/useApiList';
import { FillChecklist } from './FillChecklist';
import { getDefects, getRecord, getRecords, getTemplate, getTemplates } from './useChecklistsData';
import type { ChecklistFull, ChecklistRecord, ChecklistTemplate, DefectRow, MachineType } from './types';

type View = 'today' | 'history' | 'defects';
const ALL = '__all__';

const OUTCOME_LABELS: Record<string, string> = { ok: 'OK', defect: 'Defect', na: 'Not applicable' };
const OUTCOME_TONES: Record<string, 'success' | 'danger' | 'neutral'> = { ok: 'success', defect: 'danger', na: 'neutral' };

// Vehicle -> checklist machine type (the vehicle workbooks are "Pool Vehicles"
// for light vehicles/buses and "HOWO Tipper Trucks" for ore trucks).
function vehicleMachineType(vehicleType?: string | null): string {
  return vehicleType === 'Ore truck' ? 'HOWO Tipper Trucks' : 'Pool Vehicles';
}

function RecordDetailDialog({ recordId, onClose }: { recordId: number | null; onClose: () => void }) {
  const [record, setRecord] = useState<ChecklistRecord | null>(null);
  const [template, setTemplate] = useState<ChecklistFull | null>(null);
  const [error, setError] = useState('');
  const [templateError, setTemplateError] = useState('');
  useEffect(() => {
    if (!recordId) return;
    let live = true;
    getRecord(recordId)
      .then(async r => {
        const t = await getTemplate(r.template_id).catch(() => null);
        if (!live) return;
        setError(''); setRecord(r); setTemplate(t);
        // A template that fails to load must say so — otherwise the panel sits on
        // "Loading record…" forever, looking hung rather than broken.
        setTemplateError(t ? '' : 'This record’s checklist template could not be loaded, so its answers cannot be shown.');
      })
      .catch(e => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [recordId]);
  const byItem = useMemo(() => new Map((record?.results ?? []).map(r => [r.item_id, r])), [record]);
  return (
    <Dialog placement="right" size="lg" open={recordId !== null} onOpenChange={o => { if (!o) onClose(); }}
      title={template ? template.title : 'Checklist record'}
      description={record ? `${formatDate(record.checklist_date)}${record.performed_by ? ` · ${record.performed_by}` : ''}${record.job_card_ref ? ` · Job card ${record.job_card_ref}` : ''}` : 'Loading…'}
      footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      {error && <p className="font-sans text-body text-danger">This record could not be loaded: {error}</p>}
      {templateError && <p className="font-sans text-body text-danger">{templateError}</p>}
      {!error && !templateError && (!record || !template) && <p className="font-sans text-body text-ink-muted">Loading record…</p>}
      {record && template && (
        <div className="flex flex-col gap-5">
          {template.sections.map(section => (
            <section key={section.id} aria-label={section.title}>
              <h3 className="font-display text-section font-semibold text-ink">{section.title}</h3>
              <ul className="mt-2 flex flex-col gap-2">
                {section.items.map(item => {
                  const r = byItem.get(item.id);
                  return (
                    <li key={item.id} className="flex items-start justify-between gap-3">
                      <span className="font-sans text-body text-ink">
                        <span className="font-medium">{item.component}:</span> {item.task}
                        {r?.note ? <span className="block text-caption text-ink-muted">{r.note}</span> : null}
                      </span>
                      {r ? <StatusBadge tone={OUTCOME_TONES[r.outcome] ?? 'neutral'}>{OUTCOME_LABELS[r.outcome] ?? r.outcome}</StatusBadge>
                        : <span className="font-sans text-caption text-ink-muted">Not answered</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Dialog>
  );
}

function ChecklistsContent() {
  const params = useSearchParams();
  const vehicleId = params.get('vehicle') ? Number(params.get('vehicle')) : null;
  const [view, setView] = useState<View>('today');
  const [machine, setMachine] = useState<string | null>(params.get('machine'));
  const [vehicleLabel, setVehicleLabel] = useState<string | null>(null);
  const [vehicleError, setVehicleError] = useState('');
  const [vehicleRetry, setVehicleRetry] = useState(0);
  const [fillingId, setFillingId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [todayDone, setTodayDone] = useState<Map<number, ChecklistRecord>>(new Map());
  const [todayError, setTodayError] = useState('');
  const [history, setHistory] = useState<ChecklistRecord[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [defects, setDefects] = useState<DefectRow[] | null>(null);
  const [defectsError, setDefectsError] = useState('');
  const [defectMachine, setDefectMachine] = useState(ALL);
  const [reloadKey, setReloadKey] = useState(0);

  const machines = useApiList<MachineType>('/api/checklists/machines');

  // Vehicle deep link: resolve the fleet number + its checklist machine type.
  useEffect(() => {
    if (!vehicleId) return;
    api.get<Array<{ id: number; fleet_number: string; vehicle_type: string }>>('/api/vehicles?limit=200')
      .then(rows => {
        const v = rows.find(r => r.id === vehicleId);
        if (v) {
          setVehicleError('');
          setVehicleLabel(v.fleet_number);
          setMachine(m => m || vehicleMachineType(v.vehicle_type));
        }
      })
      .catch(e => setVehicleError((e as Error).message));
  }, [vehicleId, vehicleRetry]);

  // Today's completion + drafts for the chosen machine.
  useEffect(() => {
    if (!machine || fillingId) return;
    let live = true;
    const today = todayLocal();
    Promise.all([
      getTemplates(machine),
      getRecords({ machine_type: machine, status: 'submitted', date_from: today, date_to: today, limit: 200 }),
      getRecords({ machine_type: machine, status: 'draft', date_from: today, date_to: today, limit: 200 }),
    ]).then(([ts, done, drafts]) => {
      if (!live) return;
      setTodayError('');
      setTemplates(ts);
      const map = new Map<number, ChecklistRecord>();
      for (const r of [...drafts, ...done]) map.set(r.template_id, r);
      setTodayDone(map);
    }).catch(e => { if (live) setTodayError((e as Error).message); });
    return () => { live = false; };
  }, [machine, fillingId, reloadKey, view]);

  useEffect(() => {
    if (view !== 'history') return;
    let live = true;
    getRecords({ machine_type: machine || undefined, status: 'submitted', limit: 100 })
      .then(rows => { if (live) { setHistoryError(''); setHistory(rows); } })
      .catch(e => { if (live) setHistoryError((e as Error).message); });
    return () => { live = false; };
  }, [view, machine, reloadKey]);

  useEffect(() => {
    if (view !== 'defects') return;
    let live = true;
    getDefects({ machine_type: defectMachine === ALL ? undefined : defectMachine, limit: 200 })
      .then(rows => { if (live) { setDefectsError(''); setDefects(rows); } })
      .catch(e => { if (live) setDefectsError((e as Error).message); });
    return () => { live = false; };
  }, [view, defectMachine, reloadKey]);

  const status = deriveDataStatus({
    loaded: machines.loaded, loading: machines.loading, error: machines.error,
    errorStatus: machines.errorStatus, count: machines.items.length, transient: isTransientStatus(machines.errorStatus),
  });
  const pending = machines.loading && !machines.loaded;
  const unavailable = !machines.loaded && !machines.loading;
  const today = todayLocal();
  const dueToday = templates.filter(t => ['Daily', 'Pre-Use'].includes(t.frequency));
  const doneToday = dueToday.filter(t => todayDone.get(t.id)?.status === 'submitted').length;

  const backToTypes = () => { setFillingId(null); setMachine(null); setTemplates([]); };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Equipment' }, { label: 'Machine checklists' }]}
        title="Machine checklists"
        description="Daily and weekly inspections, filled on the phone and tracked by machine."
        actions={fillingId ? undefined : (
          <Segmented label="Checklists view" value={view} onValueChange={v => { setView(v as View); setFillingId(null); }}
            options={[{ value: 'today', label: 'Today' }, { value: 'history', label: 'History' }, { value: 'defects', label: 'Defects' }]} />
        )}
      />

      {vehicleError ? (
        <p className="font-sans text-body text-danger">
          The linked vehicle could not be loaded ({vehicleError}). Choose the machine type manually.{' '}
          <button type="button" onClick={() => setVehicleRetry(n => n + 1)} className="font-medium underline underline-offset-2">Try again</button>
        </p>
      ) : null}

      {fillingId ? (
        <FillChecklist templateId={fillingId} vehicleId={vehicleId} vehicleLabel={vehicleLabel}
          onDone={() => { setFillingId(null); setReloadKey(k => k + 1); }}
          onCancel={() => setFillingId(null)} />
      ) : view === 'today' ? (
        machine === null ? (
          <DataRegion status={status} subject="machine checklists" error={machines.error} onRetry={() => machines.refetch()}
            empty={<EmptyState icon="equipment" title="No checklists yet" description="Checklist templates appear here once they are set up for a machine type." />}>
            <p className="font-sans text-caption text-ink-muted">{machines.items.length} machine types<UpdatedCaption at={machines.updatedAt} /></p>
            <MotionList calmKey="machines" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {machines.items.map(m => (
                <MotionListItem key={m.machine_type}>
                  <RecordCard eyebrow={`${m.checklists} checklists`} title={m.machine_type}
                    onOpen={() => setMachine(m.machine_type)} openLabel={`Open ${m.machine_type} checklists`} />
                </MotionListItem>
              ))}
            </MotionList>
          </DataRegion>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <Button variant="ghost" size="sm" onClick={backToTypes}>← All machines</Button>
              <h2 className="mt-1 font-display text-section font-semibold text-ink">{machine}</h2>
              <p className="font-sans text-body-sm text-ink-muted">
                {dueToday.length ? `${doneToday} of ${dueToday.length} daily checks done today (${formatDate(today)})` : `Checks for ${formatDate(today)}`}
                {vehicleLabel ? ` · for vehicle ${vehicleLabel}` : ''}
              </p>
            </div>
            {todayError && <p className="font-sans text-body text-danger">These checklists could not be loaded: {todayError}</p>}
            <MetricGrid compact>
              <MetricTile compact label="Daily checks due today" value={dueToday.length} loading={pending} unavailable={unavailable} />
              <MetricTile compact label="Done today" value={doneToday} tone="success" loading={pending} unavailable={unavailable} />
            </MetricGrid>
            <MotionList calmKey={`${machine}-${reloadKey}`} className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {templates.map(t => {
                const rec = todayDone.get(t.id);
                const badge = rec?.status === 'submitted'
                  ? <StatusBadge tone="success">Done{rec.performed_by ? ` by ${rec.performed_by}` : ''}</StatusBadge>
                  : rec?.status === 'draft'
                    ? <StatusBadge tone="warning">Draft — tap to finish</StatusBadge>
                    : <StatusBadge tone="neutral">Outstanding</StatusBadge>;
                return (
                  <MotionListItem key={t.id}>
                    <RecordCard eyebrow={`${t.frequency} · ${t.trade}${t.document_no ? ` · ${t.document_no}` : ''}`}
                      title={t.title} status={badge}
                      facts={rec ? [{ label: 'Answered', value: <span className="tabular">{rec.answered_count ?? 0}</span> }, { label: 'Defects', value: String(rec.defect_count ?? 0) }] : []}
                      action={<Button size="sm" variant={rec?.status === 'submitted' ? 'secondary' : 'primary'} onClick={() => setFillingId(t.id)}>{rec?.status === 'submitted' ? 'View / redo' : rec?.status === 'draft' ? 'Finish draft' : 'Fill in'}</Button>}
                      onOpen={() => setFillingId(t.id)} openLabel={`Fill ${t.title}`} />
                  </MotionListItem>
                );
              })}
            </MotionList>
            {templates.length === 0 && !todayError && <EmptyState icon="equipment" title="No checklists for this machine" description="No templates are set up for this type yet." />}
          </div>
        )
      ) : view === 'history' ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select className="w-64" aria-label="Filter by machine" value={machine || ALL} onValueChange={v => setMachine(v === ALL ? null : v)}
              options={[{ value: ALL, label: 'All machines' }, ...machines.items.map(m => ({ value: m.machine_type, label: m.machine_type }))]} />
          </div>
          {historyError && <p className="font-sans text-body text-danger">History could not be loaded: {historyError}</p>}
          {history === null && !historyError && <p className="font-sans text-body text-ink-muted">Loading history…</p>}
          {history?.length === 0 && <EmptyState icon="equipment" title="Nothing submitted yet" description="Submitted checklists appear here." />}
          <MotionList calmKey={`history-${machine}-${reloadKey}`} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {(history ?? []).map(r => (
              <MotionListItem key={r.id}>
                <RecordCard eyebrow={r.machine_type || ''} title={r.template_title || 'Checklist'}
                  subtitle={`${formatDate(r.checklist_date)}${r.performed_by ? ` · ${r.performed_by}` : ''}`}
                  status={<StatusBadge tone={(r.defect_count ?? 0) > 0 ? 'danger' : 'success'}>{(r.defect_count ?? 0) > 0 ? `${r.defect_count} defects` : 'No defects'}</StatusBadge>}
                  onOpen={() => setDetailId(r.id)} openLabel={`Open record ${r.id}`} />
              </MotionListItem>
            ))}
          </MotionList>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select className="w-64" aria-label="Filter defects by machine" value={defectMachine} onValueChange={setDefectMachine}
              options={[{ value: ALL, label: 'All machines' }, ...machines.items.map(m => ({ value: m.machine_type, label: m.machine_type }))]} />
            {defects && <Tag>{defects.length} defects</Tag>}
          </div>
          {defectsError && (
            <Notice tone="danger" title="Defects could not be loaded" action={<Button size="sm" icon="refresh" onClick={() => setReloadKey(k => k + 1)}>Try again</Button>}>
              <p className="font-sans text-body-sm">{defectsError}</p>
            </Notice>
          )}
          {defects === null && !defectsError && <p className="font-sans text-body text-ink-muted">Loading defects…</p>}
          {!defectsError && defects?.length === 0 && <EmptyState icon="equipment" title="No defects recorded" description="Defects found on submitted checklists appear here." />}
          <MotionList calmKey={`defects-${defectMachine}-${reloadKey}`} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {(defects ?? []).map(d => (
              <MotionListItem key={d.id}>
                <RecordCard eyebrow={d.machine_type || d.template_title || ''} title={d.checklist_items.component}
                  facts={[
                    { label: 'Task', value: d.checklist_items.task },
                    { label: 'Date', value: formatDate(d.checklist_records.checklist_date) },
                    ...(d.note ? [{ label: 'Note', value: d.note }] : []),
                    ...(d.checklist_records.performed_by ? [{ label: 'Found by', value: d.checklist_records.performed_by }] : []),
                  ]}
                  onOpen={() => setDetailId(d.record_id)} openLabel={`Open the ${d.checklist_items.component} checklist`} />
              </MotionListItem>
            ))}
          </MotionList>
        </div>
      )}

      <RecordDetailDialog recordId={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}

export default function MachineChecklistsPage() {
  return (
    <AppShell migrated>
      <Suspense fallback={null}><ChecklistsContent /></Suspense>
    </AppShell>
  );
}
