// app/cmms/assignments/page.tsx -- CMMS assignments: a person (via their CMMS
// contact) booked to a work order for a time window. The asset is matched where
// the work order names one; unmatched assignments keep their work order text.
'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useCmmsList } from '@/components/cmms/useCmmsList';
import { DownloadXlsxButton } from '@/components/cmms/DownloadXlsxButton';
import { AssetPicker, ContactPicker } from '@/components/cmms/pickers';
import {
  Button, DataRegion, DataTable, Drawer, EmptyState, Fact, FactList, FactSection,
  Field, FilterField, FormDialog, Input, MotionList, MotionListItem, PageHeader,
  Pagination, RecordCard, RowActions, SearchField, Select, StatusBadge, Toolbar,
  UpdatedCaption, ViewToggle, VIEW_CARDS_TABLE, ZoomLink, deriveDataStatus,
  isTransientStatus, useViewPreference, type Column,
} from '@/components/ui-system';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';
import {
  cmmsFilters, cmmsSummary, createAssignment, deleteAssignment, getAssignment, listAssignments,
  personName, updateAssignment,
  type CmmsAssignment, type CmmsAssignmentDetail,
  exportAssignmentsXlsx,
} from '@/lib/cmms';

const ALL = 'all';
const PAGE_SIZES = [25, 50, 100].map(n => ({ value: String(n), label: `${n} per page` }));

const windowText = (a: CmmsAssignment) => {
  const short = (v: string | null) => (v ? v.slice(0, 16).replace('T', ' ') : '');
  const from = short(a.starts_at);
  const to = short(a.ends_at);
  if (from && to) return `${from} to ${to}`;
  return from || to || 'No window recorded';
};

const titleOf = (a: CmmsAssignment) => a.work_order_text || a.asset_text || `Assignment ${a.assignment_number}`;

function StatusTag({ assignment }: { assignment: CmmsAssignment }) {
  return (
    <StatusBadge tone={assignment.assignment_status === 'Assigned' ? 'success' : 'neutral'} icon={assignment.assignment_status === 'Assigned' ? 'check' : 'pending'}>
      {assignment.assignment_status || 'Not recorded'}
    </StatusBadge>
  );
}

interface AssignmentForm {
  assignment_number: string;
  contact_id: string;
  asset_id: string;
  work_order_text: string;
  asset_text: string;
  starts_at: string;
  ends_at: string;
  assignment_status: string;
  status_code: string;
}

const blankForm = (): AssignmentForm => ({
  assignment_number: '', contact_id: '', asset_id: '', work_order_text: '',
  asset_text: '', starts_at: '', ends_at: '', assignment_status: '', status_code: '',
});

function AssignmentFormDialog({ open, item, statuses, onOpenChange, onSave }: {
  open: boolean;
  item: CmmsAssignment | null;
  statuses: string[];
  onOpenChange: (open: boolean) => void;
  onSave: (id: number | null, body: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState<AssignmentForm>(blankForm);
  const [touched, setTouched] = useState(false);
  useResetOnOpen(dialogKey(open, item?.id), () => {
    setTouched(false);
    setForm(item ? {
      assignment_number: String(item.assignment_number),
      contact_id: item.contact_id === null ? '' : String(item.contact_id),
      asset_id: item.asset_id === null ? '' : String(item.asset_id),
      work_order_text: item.work_order_text ?? '',
      asset_text: item.asset_text ?? '',
      starts_at: item.starts_at ? item.starts_at.slice(0, 16) : '',
      ends_at: item.ends_at ? item.ends_at.slice(0, 16) : '',
      assignment_status: item.assignment_status ?? '',
      status_code: item.status_code ?? '',
    } : blankForm());
  });
  const set = (patch: Partial<AssignmentForm>) => setForm(f => ({ ...f, ...patch }));
  const missingNumber = !form.assignment_number.trim();

  const submit = async () => {
    setTouched(true);
    if (missingNumber) return false;
    const optional = (v: string) => (v.trim() === '' ? null : v.trim());
    const idOrNull = (v: string) => (v === '' ? null : Number(v));
    const stamp = (v: string) => (v.trim() === '' ? null : new Date(v).toISOString());
    await onSave(item?.id ?? null, {
      assignment_number: Number(form.assignment_number),
      contact_id: idOrNull(form.contact_id),
      asset_id: idOrNull(form.asset_id),
      work_order_text: optional(form.work_order_text),
      asset_text: optional(form.asset_text),
      starts_at: stamp(form.starts_at),
      ends_at: stamp(form.ends_at),
      assignment_status: optional(form.assignment_status),
      status_code: optional(form.status_code),
    });
    toast.success(item ? 'CMMS assignment updated.' : 'CMMS assignment added.');
  };

  return (
    <FormDialog
      open={open} onOpenChange={onOpenChange}
      title={item ? 'Edit assignment' : 'Add assignment'}
      description={item ? `Assignment ${item.assignment_number}` : 'The assignment number is required. The person comes from the contact.'}
      submitLabel={item ? 'Update assignment' : 'Add assignment'}
      onSubmit={submit} size="lg" zoomId={item ? undefined : 'cmms-assignments:new'}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Assignment number" required error={touched && missingNumber ? 'Enter the assignment number.' : undefined}>
          <Input type="number" inputMode="numeric" value={form.assignment_number} onChange={e => set({ assignment_number: e.target.value })} />
        </Field>
        <Field label="Status" optional>
          <Select aria-label="Assignment status" value={form.assignment_status || '__none__'}
            onValueChange={v => set({ assignment_status: v === '__none__' ? '' : v })}
            options={[{ value: '__none__', label: 'Not set' }, ...statuses.map(s => ({ value: s, label: s }))]} />
        </Field>
        <Field label="Person (CMMS contact)" optional>
          <ContactPicker
            value={form.contact_id} onValueChange={v => set({ contact_id: v })}
            placeholder="Search contacts"
            initialOption={item?.contact_id ? { value: String(item.contact_id), label: item.employee_id || 'Linked contact' } : undefined}
          />
        </Field>
        <Field label="Asset" optional>
          <AssetPicker
            value={form.asset_id} onValueChange={v => set({ asset_id: v })}
            placeholder="Search assets"
            initialOption={item?.asset_id ? { value: String(item.asset_id), label: item.asset_text || 'Linked asset' } : undefined}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Work order" optional>
            <Input value={form.work_order_text} onChange={e => set({ work_order_text: e.target.value })} placeholder="Southwell Winder - Weekly PM - Fitter" />
          </Field>
        </div>
        <Field label="From" optional><Input type="datetime-local" value={form.starts_at} onChange={e => set({ starts_at: e.target.value })} /></Field>
        <Field label="To" optional><Input type="datetime-local" value={form.ends_at} onChange={e => set({ ends_at: e.target.value })} /></Field>
        <Field label="Asset text (when no asset is linked)" optional>
          <Input value={form.asset_text} onChange={e => set({ asset_text: e.target.value })} />
        </Field>
        <Field label="Status code" optional>
          <Input value={form.status_code} onChange={e => set({ status_code: e.target.value })} placeholder="P" />
        </Field>
      </div>
    </FormDialog>
  );
}

function AssignmentDetailDrawer({ assignmentId, onClose, onEdit, onDelete }: {
  assignmentId: number | null;
  onClose: () => void;
  onEdit: (assignment: CmmsAssignment) => void;
  onDelete: (assignment: CmmsAssignment) => void;
}) {
  const [loaded, setLoaded] = useState<{ forId: number; detail: CmmsAssignmentDetail } | null>(null);
  const [failed, setFailed] = useState<{ forId: number; message: string } | null>(null);

  useEffect(() => {
    if (assignmentId === null) return;
    let live = true;
    void getAssignment(assignmentId)
      .then(d => { if (live) setLoaded({ forId: assignmentId, detail: d }); })
      .catch(e => { if (live) setFailed({ forId: assignmentId, message: e instanceof Error ? e.message : 'The assignment could not be loaded.' }); });
    return () => { live = false; };
  }, [assignmentId]);

  const detail = loaded?.forId === assignmentId ? loaded.detail : null;
  const loadError = failed?.forId === assignmentId ? failed.message : null;
  const assignment = detail?.assignment ?? null;

  return (
    <Drawer
      open={assignmentId !== null} onOpenChange={o => { if (!o) onClose(); }}
      title={assignment ? titleOf(assignment) : 'CMMS assignment'}
      description={assignment ? `Assignment ${assignment.assignment_number}` : undefined}
      footer={assignment ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" icon="close" onClick={onClose}>Close</Button>
          <span className="flex-1" />
          <Button variant="danger" icon="delete" onClick={() => onDelete(assignment)}>Delete</Button>
          <Button variant="primary" icon="edit" onClick={() => onEdit(assignment)}>Edit</Button>
        </div>
      ) : undefined}
    >
      {loadError ? (
        <p className="font-sans text-body text-danger">{loadError}</p>
      ) : !detail ? (
        <p className="font-sans text-body-sm text-ink-muted">Loading the assignment…</p>
      ) : assignment && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusTag assignment={assignment} />
            {assignment.status_code && <StatusBadge tone="neutral">{assignment.status_code}</StatusBadge>}
          </div>
          <FactList columns={3}>
            <Fact label="Assignment number">{assignment.assignment_number}</Fact>
            <Fact label="Window">{windowText(assignment)}</Fact>
            <Fact label="Work order">{assignment.work_order_text}</Fact>
          </FactList>

          <FactSection title="Person">
            {detail.employee ? (
              <>
                <FactList columns={3}>
                  <Fact label="Name">{personName(detail.employee)}</Fact>
                  <Fact label="Mine number">{detail.employee.employee_id}</Fact>
                  <Fact label="Designation">{detail.employee.designation}</Fact>
                  <Fact label="Section">{detail.employee.section}</Fact>
                  <Fact label="Phone">{detail.employee.phone}</Fact>
                  <Fact label="Email">{detail.employee.email}</Fact>
                </FactList>
                {detail.contact && (
                  <p className="mt-2">
                    <Link className="font-sans text-body-sm text-action underline underline-offset-2" href={`/cmms/contacts?contact=${detail.contact.id}`}>
                      Open the CMMS contact
                    </Link>
                  </p>
                )}
              </>
            ) : (
              <p className="font-sans text-body-sm text-ink-muted">
                {assignment.employee_id ? `Mine number ${assignment.employee_id} (no linked contact).` : 'No person linked to this assignment yet.'}
              </p>
            )}
          </FactSection>

          <FactSection title="Asset">
            {detail.asset ? (
              <>
                <p className="font-sans text-body text-ink">
                  {detail.asset.description} <span className="font-mono text-caption text-ink-muted">{detail.asset.asset_code}</span>
                </p>
                <p className="mt-1">
                  <Link className="font-sans text-body-sm text-action underline underline-offset-2" href={`/cmms/assets?asset=${detail.asset.id}`}>
                    Open the CMMS asset
                  </Link>
                </p>
              </>
            ) : (
              <p className="font-sans text-body-sm text-ink-muted">{assignment.asset_text || 'No asset matched yet.'}</p>
            )}
          </FactSection>

          <FactSection title="Scheduled work orders">
            {detail.scheduled_work_orders.length === 0 ? (
              <p className="font-sans text-body-sm text-ink-muted">No scheduled work order uses this wording yet.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {detail.scheduled_work_orders.map(s => (
                  <li key={s.id} className="font-sans text-body text-ink">
                    <Link className="underline-offset-2 hover:underline" href={`/cmms/scheduled-work-orders?swo=${s.id}`}>
                      {s.description}
                    </Link>
                    <span className="text-ink-muted"> — {s.schedule_interval || 'No interval recorded'}{s.schedule_interval_amount ? ` × ${s.schedule_interval_amount}` : ''}{s.enabled ? '' : ' · Disabled'}</span>
                  </li>
                ))}
              </ul>
            )}
          </FactSection>
        </div>
      )}
    </Drawer>
  );
}

function AssignmentsContent() {
  const confirmDelete = useConfirmDelete();
  const query = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(ALL);
  const [withoutAsset, setWithoutAsset] = useState(ALL);
  const [withoutCount, setWithoutCount] = useState<number | null>(null);
  const [assetId, setAssetId] = useState<number | null>(() => {
    const id = Number(query.get('asset_id'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [contactId, setContactId] = useState<number | null>(() => {
    const id = Number(query.get('contact_id'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [view, setView] = useViewPreference('cmms-assignments', VIEW_CARDS_TABLE, 'table');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CmmsAssignment | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(() => {
    const id = Number(query.get('assignment'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });
  const [statuses, setStatuses] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    void cmmsFilters().then(f => { if (live) setStatuses(f.assignment_statuses ?? []); }).catch(() => {});
    void cmmsSummary().then(s => { if (live) setWithoutCount(s.assignments_without_asset); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const params = useMemo(() => ({
    q: search,
    assignment_status: status === ALL ? undefined : status,
    without_asset: withoutAsset === 'without' ? true : undefined,
    asset_id: assetId ?? undefined,
    contact_id: contactId ?? undefined,
    page,
    page_size: pageSize,
  }), [search, status, withoutAsset, assetId, contactId, page, pageSize]);
  const list = useCmmsList<CmmsAssignment>(
    useCallback(signal => listAssignments(params, signal), [params]),
    JSON.stringify(params),
  );

  const linked = assetId !== null || contactId !== null;
  const hasFilters = search !== '' || status !== ALL || withoutAsset !== ALL || linked;
  const clear = () => { setSearch(''); setStatus(ALL); setWithoutAsset(ALL); setAssetId(null); setContactId(null); setPage(1); };
  const dataStatus = deriveDataStatus({
    loaded: list.loaded, loading: list.loading,
    error: list.error, errorStatus: list.errorStatus,
    count: list.total, transient: isTransientStatus(list.errorStatus),
  });

  const openForm = (item: CmmsAssignment | null) => { setViewingId(null); setEditing(item); setFormOpen(true); };
  const save = async (id: number | null, body: Record<string, unknown>) => {
    try {
      if (id === null) await createAssignment(body);
      else await updateAssignment(id, body);
    } catch (e) {
      throw new Error(`The CMMS assignment was not saved: ${(e as Error).message}`);
    }
    await list.refetch();
  };
  const remove = (item: CmmsAssignment) => {
    void confirmDelete({
      title: `Delete assignment ${item.assignment_number}?`,
      message: 'The assignment leaves the register.',
      what: `assignment ${item.assignment_number}`,
      run: async () => { await deleteAssignment(item.id); setViewingId(null); },
      done: 'CMMS assignment deleted.',
      after: () => list.refetch(),
    });
  };

  const COLUMNS: Column<CmmsAssignment>[] = [
    {
      id: 'work_order_text', header: 'Work', sticky: true,
      cell: a => (<div><p className="font-medium text-ink">{titleOf(a)}</p><p className="text-caption text-ink-muted">{a.asset_text}</p></div>),
    },
    { id: 'employee_id', header: 'Person (mine no.)', hideBelow: 'md', cell: a => a.employee_id ? <span className="font-mono">{a.employee_id}</span> : <span className="text-ink-muted">None</span> },
    { id: 'starts_at', header: 'Window', hideBelow: 'lg', cell: a => windowText(a) },
    { id: 'assignment_status', header: 'Status', cell: a => <StatusTag assignment={a} /> },
  ];

  const calmKey = JSON.stringify([params]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="CMMS Assignments"
        description="Who is booked to which work, and when. Open the asset or the person from any assignment."
        actions={(
          <ZoomLink zoomId="cmms-assignments:new" className="inline-block">
            <Button variant="primary" icon="plus" disabled={!list.loaded} onClick={() => openForm(null)}>Add assignment</Button>
          </ZoomLink>
        )}
      />

      <Toolbar
        filtered={hasFilters} onClear={clear}
        activeCount={[status !== ALL, withoutAsset !== ALL, linked].filter(Boolean).length}
        trailing={(
          <>
            <DownloadXlsxButton filenameBase="CMMS Assignments" noun="assignments" count={list.total} disabled={!list.loaded} load={() => exportAssignmentsXlsx(params)} />
            <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
          </>
        )}
        moreFilters={(
          <>
            <FilterField label="Status"><Select aria-label="Filter by status" value={status} onValueChange={v => { setStatus(v); setPage(1); }} options={[{ value: ALL, label: 'All statuses' }, ...statuses.map(s => ({ value: s, label: s }))]} /></FilterField>
            <FilterField label="Asset match"><Select aria-label="Filter by asset match" value={withoutAsset} onValueChange={v => { setWithoutAsset(v); setPage(1); }} options={[{ value: ALL, label: 'All assignments' }, { value: 'without', label: withoutCount !== null ? `Without an asset (${withoutCount})` : 'Without an asset' }]} /></FilterField>
          </>
        )}
      >
        <SearchField value={search} onValueChange={v => { setSearch(v); setPage(1); }} placeholder="Search work order, asset or person" wrapperClassName="min-w-56 max-w-md flex-1 max-md:max-w-none max-md:basis-full" />
      </Toolbar>

      <DataRegion
        status={dataStatus} subject="CMMS assignments" error={list.error} onRetry={() => list.refetch()}
        empty={hasFilters
          ? <EmptyState icon="search" title="No assignments match" description="Try a different search or filter." action={<Button onClick={clear}>Clear filters</Button>} />
          : <EmptyState icon="task" title="No CMMS assignments yet" description="Add the first assignment to start the register." action={<ZoomLink zoomId="cmms-assignments:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>Add assignment</Button></ZoomLink>} />}
      >
        <p className="font-sans text-caption text-ink-muted">{list.total} assignments{hasFilters ? ' (filtered)' : ''}<UpdatedCaption at={list.updatedAt} /></p>
        {view === 'cards' ? (
          <MotionList calmKey={calmKey} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.items.map(a => (
              <MotionListItem key={a.id}>
                <ZoomLink zoomId={`cmms-assignments:rec:${a.id}`}>
                  <RecordCard
                    eyebrow={<span className="font-mono">Assignment {a.assignment_number}</span>}
                    title={titleOf(a)}
                    status={<StatusTag assignment={a} />}
                    facts={[
                      { label: 'Person (mine no.)', value: a.employee_id || 'Not linked' },
                      { label: 'Window', value: windowText(a) },
                      { label: 'Asset', value: a.asset_id ? (a.asset_text || 'Linked') : 'Not matched' },
                    ]}
                    action={<RowActions subject={`assignment ${a.assignment_number}`} onEdit={() => openForm(a)} onDelete={() => remove(a)} />}
                    onOpen={() => setViewingId(a.id)} openLabel={`View assignment ${a.assignment_number}`}
                  />
                </ZoomLink>
              </MotionListItem>
            ))}
          </MotionList>
        ) : (
          <DataTable
            caption="CMMS assignments" rows={list.items} columns={COLUMNS} getRowId={a => String(a.id)}
            stillKey={calmKey}
            onRowActivate={a => setViewingId(a.id)}
            rowActions={a => <RowActions subject={`assignment ${a.assignment_number}`} onEdit={() => openForm(a)} onDelete={() => remove(a)} />}
          />
        )}
        {list.total > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Pagination page={page} pageSize={pageSize} total={list.total} onPageChange={setPage} className="min-w-0 flex-1" />
            <Select className="w-36" aria-label="Items per page" value={String(pageSize)} onValueChange={v => { setPageSize(Number(v)); setPage(1); }} options={PAGE_SIZES} />
          </div>
        )}
      </DataRegion>

      <AssignmentDetailDrawer
        assignmentId={viewingId}
        onClose={() => setViewingId(null)}
        onEdit={a => openForm(a)}
        onDelete={a => remove(a)}
      />
      <AssignmentFormDialog
        open={formOpen} item={editing} statuses={statuses}
        onOpenChange={o => { setFormOpen(o); if (!o) setEditing(null); }}
        onSave={save}
      />
    </div>
  );
}

export default function CmmsAssignmentsPage() {
  return (
    <AppShell migrated>
      <Suspense fallback={null}><AssignmentsContent /></Suspense>
    </AppShell>
  );
}
