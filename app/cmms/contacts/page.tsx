// app/cmms/contacts/page.tsx -- CMMS contacts: people from the personnel
// register only. Phone, email, designation and section are read live from
// Personnel on every load; CMMS keeps only its own fields (calendar, category,
// company, contact code) beside the person link.
'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AppShell } from '@/components/app-shell';
import { useCmmsList } from '@/components/cmms/useCmmsList';
import { DownloadXlsxButton } from '@/components/cmms/DownloadXlsxButton';
import { EmployeePicker } from '@/components/cmms/pickers';
import {
  Button, DataRegion, DataTable, Drawer, EmptyState, Fact, FactList, FactSection,
  Field, FormDialog, Input, MotionList, MotionListItem, PageHeader, Pagination,
  RecordCard, RowActions, SearchField, Select, StatusBadge, Toolbar, UpdatedCaption,
  ViewToggle, VIEW_CARDS_TABLE, ZoomLink, deriveDataStatus, isTransientStatus,
  useViewPreference, type Column,
} from '@/components/ui-system';
import { useConfirmDelete } from '@/lib/useConfirmDelete';
import { dialogKey, useResetOnOpen } from '@/lib/useResetOnOpen';
import {
  createContact, deleteContact, getContact, listContacts, personName, updateContact,
  type CmmsContact, type CmmsContactDetail,
  exportContactsXlsx,
} from '@/lib/cmms';

const PAGE_SIZES = [25, 50, 100].map(n => ({ value: String(n), label: `${n} per page` }));

interface ContactForm {
  employeeDbId: string;
  contact_code: string;
  emaint_number: string;
  calendar: string;
  category: string;
  company: string;
}

const blankForm = (): ContactForm => ({
  employeeDbId: '', contact_code: '', emaint_number: '', calendar: '', category: '', company: '',
});

function ContactFormDialog({ open, item, onOpenChange, onSave }: {
  open: boolean;
  item: CmmsContact | null;
  onOpenChange: (open: boolean) => void;
  onSave: (id: number | null, body: Record<string, unknown>) => Promise<void>;
}) {
  const [form, setForm] = useState<ContactForm>(blankForm);
  const [touched, setTouched] = useState(false);
  useResetOnOpen(dialogKey(open, item?.id), () => {
    setTouched(false);
    setForm(item ? {
      employeeDbId: String(item.employee_db_id),
      contact_code: item.contact_code ?? '',
      emaint_number: item.emaint_number === null ? '' : String(item.emaint_number),
      calendar: item.calendar ?? '',
      category: item.category ?? '',
      company: item.company ?? '',
    } : blankForm());
  });
  const set = (patch: Partial<ContactForm>) => setForm(f => ({ ...f, ...patch }));
  const missingPerson = !form.employeeDbId;
  const employee = item?.employee ?? null;

  const submit = async () => {
    setTouched(true);
    if (missingPerson) return false;
    const optional = (v: string) => (v.trim() === '' ? null : v.trim());
    await onSave(item?.id ?? null, {
      employee_db_id: Number(form.employeeDbId),
      contact_code: optional(form.contact_code),
      emaint_number: form.emaint_number.trim() === '' ? null : Number(form.emaint_number),
      calendar: optional(form.calendar),
      category: optional(form.category),
      company: optional(form.company),
    });
    toast.success(item ? 'CMMS contact updated.' : 'CMMS contact linked.');
  };

  return (
    <FormDialog
      open={open} onOpenChange={onOpenChange}
      title={item ? 'Edit CMMS contact' : 'Link a person'}
      description="Contacts come from the personnel register only. Phone and email stay on the person record."
      submitLabel={item ? 'Update contact' : 'Link contact'}
      onSubmit={submit} size="lg" zoomId={item ? undefined : 'cmms-contacts:new'}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Person (personnel register)" required error={touched && missingPerson ? 'Choose a person from Personnel.' : undefined}>
            <EmployeePicker
              value={form.employeeDbId}
              onValueChange={v => set({ employeeDbId: v })}
              placeholder="Search by name or mine number"
              initialOption={employee ? {
                value: String(employee.id),
                label: personName(employee),
                description: [employee.employee_id, employee.designation].filter(Boolean).join(' · ') || undefined,
              } : undefined}
            />
          </Field>
        </div>
        <Field label="Contact code" optional><Input value={form.contact_code} onChange={e => set({ contact_code: e.target.value })} placeholder="PAM" /></Field>
        <Field label="eMaint number" optional><Input type="number" inputMode="numeric" value={form.emaint_number} onChange={e => set({ emaint_number: e.target.value })} /></Field>
        <Field label="Calendar" optional><Input value={form.calendar} onChange={e => set({ calendar: e.target.value })} placeholder="Default" /></Field>
        <Field label="Category (CMMS title)" optional><Input value={form.category} onChange={e => set({ category: e.target.value })} placeholder="Fitter" /></Field>
        <div className="sm:col-span-2">
          <Field label="Company" optional><Input value={form.company} onChange={e => set({ company: e.target.value })} placeholder="BRECKRIDGE" /></Field>
        </div>
      </div>
    </FormDialog>
  );
}

function ContactDetailDrawer({ contactId, onClose, onEdit, onDelete }: {
  contactId: number | null;
  onClose: () => void;
  onEdit: (contact: CmmsContact) => void;
  onDelete: (contact: CmmsContact) => void;
}) {
  const [loaded, setLoaded] = useState<{ forId: number; detail: CmmsContactDetail } | null>(null);
  const [failed, setFailed] = useState<{ forId: number; message: string } | null>(null);

  useEffect(() => {
    if (contactId === null) return;
    let live = true;
    void getContact(contactId)
      .then(d => { if (live) setLoaded({ forId: contactId, detail: d }); })
      .catch(e => { if (live) setFailed({ forId: contactId, message: e instanceof Error ? e.message : 'The contact could not be loaded.' }); });
    return () => { live = false; };
  }, [contactId]);

  const detail = loaded?.forId === contactId ? loaded.detail : null;
  const loadError = failed?.forId === contactId ? failed.message : null;
  const contact = detail?.contact ?? null;
  const employee = detail?.employee ?? null;

  return (
    <Drawer
      open={contactId !== null} onOpenChange={o => { if (!o) onClose(); }}
      title={employee ? personName(employee) : (contact?.contact_code ?? 'CMMS contact')}
      description={employee?.employee_id ?? contact?.employee_id}
      footer={contact ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" icon="close" onClick={onClose}>Close</Button>
          <span className="flex-1" />
          <Button variant="danger" icon="delete" onClick={() => onDelete(contact)}>Unlink</Button>
          <Button variant="primary" icon="edit" onClick={() => onEdit(contact)}>Edit</Button>
        </div>
      ) : undefined}
    >
      {loadError ? (
        <p className="font-sans text-body text-danger">{loadError}</p>
      ) : !detail ? (
        <p className="font-sans text-body-sm text-ink-muted">Loading the contact…</p>
      ) : contact && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            {employee?.archived && <StatusBadge tone="danger" icon="inactive">Archived in Personnel</StatusBadge>}
            {contact.category && <StatusBadge tone="neutral">{contact.category}</StatusBadge>}
          </div>

          <FactSection title="Personnel record">
            {employee ? (
              <>
                <FactList columns={3}>
                  <Fact label="Mine number">{employee.employee_id}</Fact>
                  <Fact label="Designation">{employee.designation}</Fact>
                  <Fact label="Department">{employee.department}</Fact>
                  <Fact label="Section">{employee.section}</Fact>
                  <Fact label="Phone">{employee.phone}</Fact>
                  <Fact label="Email">{employee.email}</Fact>
                </FactList>
                <p className="mt-2">
                  <Link className="font-sans text-body-sm text-action underline underline-offset-2" href={`/employees?highlight=${encodeURIComponent(employee.employee_id ?? '')}`}>
                    Open in Personnel
                  </Link>
                </p>
              </>
            ) : (
              <p className="font-sans text-body-sm text-ink-muted">This person is no longer in the personnel register view.</p>
            )}
          </FactSection>

          <FactSection title="CMMS contact">
            <FactList columns={3}>
              <Fact label="Contact code">{contact.contact_code}</Fact>
              <Fact label="eMaint number">{contact.emaint_number ?? ''}</Fact>
              <Fact label="Calendar">{contact.calendar}</Fact>
              <Fact label="Category">{contact.category}</Fact>
              <Fact label="Company">{contact.company}</Fact>
            </FactList>
          </FactSection>

          <FactSection title="Assignments">
            {detail.assignments.length === 0 ? (
              <p className="font-sans text-body-sm text-ink-muted">No assignments for this person.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {detail.assignments.map(a => (
                  <li key={a.id} className="font-sans text-body text-ink">
                    <Link className="underline-offset-2 hover:underline" href={`/cmms/assignments?contact_id=${contact.id}`}>
                      {a.work_order_text || a.asset_text || `Assignment ${a.assignment_number}`}
                    </Link>
                    <span className="text-ink-muted"> — {a.assignment_status || 'Status not recorded'}</span>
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

function ContactsContent() {
  const confirmDelete = useConfirmDelete();
  const query = useSearchParams();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [view, setView] = useViewPreference('cmms-contacts', VIEW_CARDS_TABLE, 'table');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CmmsContact | null>(null);
  const [viewingId, setViewingId] = useState<number | null>(() => {
    const raw = query.get('contact');
    const id = raw ? Number(raw) : NaN;
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  const params = useMemo(() => ({ q: search, page, page_size: pageSize }), [search, page, pageSize]);
  const list = useCmmsList<CmmsContact>(
    useCallback(signal => listContacts(params, signal), [params]),
    JSON.stringify(params),
  );

  const hasFilters = search !== '';
  const clear = () => { setSearch(''); setPage(1); };
  const dataStatus = deriveDataStatus({
    loaded: list.loaded, loading: list.loading,
    error: list.error, errorStatus: list.errorStatus,
    count: list.total, transient: isTransientStatus(list.errorStatus),
  });

  const openForm = (item: CmmsContact | null) => { setViewingId(null); setEditing(item); setFormOpen(true); };
  const save = async (id: number | null, body: Record<string, unknown>) => {
    try {
      if (id === null) await createContact(body);
      else await updateContact(id, body);
    } catch (e) {
      throw new Error(`The CMMS contact was not saved: ${(e as Error).message}`);
    }
    await list.refetch();
  };
  const remove = (item: CmmsContact) => {
    const name = personName(item.employee ?? null);
    void confirmDelete({
      title: `Unlink ${name}?`,
      message: 'The CMMS contact link is removed. The personnel record is not touched.',
      what: name,
      run: async () => { await deleteContact(item.id); setViewingId(null); },
      done: 'CMMS contact unlinked.',
      after: () => list.refetch(),
    });
  };

  const COLUMNS: Column<CmmsContact>[] = [
    {
      id: 'employee', header: 'Person', sticky: true,
      cell: c => (
        <div>
          <p className="font-medium text-ink">{personName(c.employee ?? null)}</p>
          <p className="font-mono text-caption text-ink-muted">{c.employee?.employee_id ?? c.employee_id}</p>
        </div>
      ),
    },
    { id: 'designation', header: 'Designation', hideBelow: 'md', cell: c => c.employee?.designation || <span className="text-ink-muted">None</span> },
    { id: 'category', header: 'CMMS category', hideBelow: 'lg', cell: c => c.category || <span className="text-ink-muted">None</span> },
    { id: 'phone', header: 'Phone', hideBelow: 'lg', cell: c => c.employee?.phone || <span className="text-ink-muted">None</span> },
  ];

  const calmKey = JSON.stringify([params]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="CMMS Contacts"
        description="People from the personnel register, linked to CMMS. Contact details always come from Personnel."
        actions={(
          <ZoomLink zoomId="cmms-contacts:new" className="inline-block">
            <Button variant="primary" icon="plus" disabled={!list.loaded} onClick={() => openForm(null)}>Link a person</Button>
          </ZoomLink>
        )}
      />

      <Toolbar filtered={hasFilters} onClear={clear} trailing={(
          <>
            <DownloadXlsxButton filenameBase="CMMS Contacts" noun="contacts" count={list.total} disabled={!list.loaded} load={() => exportContactsXlsx(params)} />
            <ViewToggle value={view} onValueChange={setView} options={VIEW_CARDS_TABLE} />
          </>
        )}>
        <SearchField value={search} onValueChange={v => { setSearch(v); setPage(1); }} placeholder="Search name, mine number, category or company" wrapperClassName="min-w-56 max-w-md flex-1 max-md:max-w-none max-md:basis-full" />
      </Toolbar>

      <DataRegion
        status={dataStatus} subject="CMMS contacts" error={list.error} onRetry={() => list.refetch()}
        empty={hasFilters
          ? <EmptyState icon="search" title="No contacts match" description="Try a different search." action={<Button onClick={clear}>Clear search</Button>} />
          : <EmptyState icon="employees" title="No CMMS contacts yet" description="Link the first person from Personnel." action={<ZoomLink zoomId="cmms-contacts:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openForm(null)}>Link a person</Button></ZoomLink>} />}
      >
        <p className="font-sans text-caption text-ink-muted">{list.total} contacts{hasFilters ? ' (filtered)' : ''}<UpdatedCaption at={list.updatedAt} /></p>
        {view === 'cards' ? (
          <MotionList calmKey={calmKey} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {list.items.map(c => (
              <MotionListItem key={c.id}>
                <ZoomLink zoomId={`cmms-contacts:rec:${c.id}`}>
                  <RecordCard
                    eyebrow={<span className="font-mono">{c.employee?.employee_id ?? c.employee_id}{c.contact_code ? <span className="font-sans"> · {c.contact_code}</span> : null}</span>}
                    title={personName(c.employee ?? null)}
                    status={c.employee?.archived
                      ? <StatusBadge tone="danger" icon="inactive">Archived</StatusBadge>
                      : c.category ? <StatusBadge tone="neutral">{c.category}</StatusBadge> : undefined}
                    facts={[
                      { label: 'Designation', value: c.employee?.designation || 'Not recorded' },
                      { label: 'Section', value: c.employee?.section || 'Not recorded' },
                      { label: 'Phone', value: c.employee?.phone ? <a className="underline underline-offset-2" href={`tel:${c.employee.phone.replace(/[^+0-9]/g, '')}`}>{c.employee.phone}</a> : 'Not recorded' },
                      { label: 'Email', value: c.employee?.email || 'Not recorded' },
                    ]}
                    action={<RowActions subject={personName(c.employee ?? null)} onEdit={() => openForm(c)} onDelete={() => remove(c)} />}
                    onOpen={() => setViewingId(c.id)} openLabel={`View ${personName(c.employee ?? null)}`}
                  />
                </ZoomLink>
              </MotionListItem>
            ))}
          </MotionList>
        ) : (
          <DataTable
            caption="CMMS contacts" rows={list.items} columns={COLUMNS} getRowId={c => String(c.id)}
            stillKey={calmKey}
            onRowActivate={c => setViewingId(c.id)}
            rowActions={c => <RowActions subject={personName(c.employee ?? null)} onEdit={() => openForm(c)} onDelete={() => remove(c)} />}
          />
        )}
        {list.total > pageSize && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Pagination page={page} pageSize={pageSize} total={list.total} onPageChange={setPage} className="min-w-0 flex-1" />
            <Select className="w-36" aria-label="Items per page" value={String(pageSize)} onValueChange={v => { setPageSize(Number(v)); setPage(1); }} options={PAGE_SIZES} />
          </div>
        )}
      </DataRegion>

      <ContactDetailDrawer
        contactId={viewingId}
        onClose={() => setViewingId(null)}
        onEdit={c => openForm(c)}
        onDelete={c => remove(c)}
      />
      <ContactFormDialog
        open={formOpen} item={editing}
        onOpenChange={o => { setFormOpen(o); if (!o) setEditing(null); }}
        onSave={save}
      />
    </div>
  );
}

export default function CmmsContactsPage() {
  return (
    <AppShell migrated>
      <Suspense fallback={null}><ContactsContent /></Suspense>
    </AppShell>
  );
}
