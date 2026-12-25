// app/experimental/person-record/page.tsx — EXPERIMENTAL person record page in the Lifted Drop 3D card
// treatment (see lifted-card.css and the Denford CV design journey): one employee's record as a MyOffice
// module page — picker, key-status cells, person details, working Overview/Activity/Documents tabs, and
// Edit handed over to the real Employees register form. Real register data (useRoster), audit history from
// the server log (managers), documents matched by name. Nothing here writes employee data itself.
'use client';

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import {
  Button, Combobox, EmailLink, LoadingPulse, Notice, PhoneLinks, Segmented, StatusBadge,
  Tabs, TabsContent, TabsList, TabsTrigger, buttonVariants,
} from '@/components/ui-system';
import { useAuth } from '@/lib/auth-context';
import { useApiList } from '@/lib/useApiList';
import { useDepartmentSwitch, type DepartmentView } from '@/lib/useDepartmentSwitch';
import { fmtDate, fmtDateTime } from '@/components/shared/utils';
import { useRoster } from '@/app/employees/useEmployeesData';
import type { Employee } from '@/app/employees/types';
import { who, changedFields, type AuditEntry } from '@/components/shared/RecordHistory';
import { useDocumentSearch } from '@/app/documents/useDocumentsData';
import { NO_FILTERS } from '@/app/documents/documentLogic';
import './lifted-card.css';

const fullName = (e: Employee) => `${e.first_name} ${e.last_name}`.trim();
const ACTION_LABEL: Record<string, string> = {
  create: 'Created', update: 'Edited', approve: 'Approved', reject: 'Rejected', cancel: 'Cancelled', delete: 'Deleted', upsert: 'Saved',
};

function ActivityRows({ entries }: { entries: AuditEntry[] }) {
  return (
    <ul className="lc-activity">
      {entries.map(entry => {
        const fields = entry.action === 'update' ? changedFields(entry.changes) : '';
        return (
          <li key={entry.id}>
            <span className="lc-when">{fmtDateTime(entry.at).split(',')[0]}</span>
            <span className="lc-what">
              <strong>{ACTION_LABEL[entry.action] ?? entry.action}</strong>
              <span>by {who(entry)}{fields ? ` · changed ${fields}` : ''}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function DocumentsTab({ employee }: { employee: Employee }) {
  const name = fullName(employee);
  const search = useDocumentSearch({ kind: 'home' }, { ...NO_FILTERS, q: name });
  const result = search.result;
  if (search.loading && !result) return <LoadingPulse compact label={`Searching documents for ${name}`} />;
  if (search.error && !result) {
    return (
      <Notice tone="warning" title="Documents could not be loaded" action={<Button size="sm" icon="refresh" onClick={() => { void search.refetch(); }}>Try again</Button>}>
        {search.error}
      </Notice>
    );
  }
  const items = result?.items ?? [];
  return (
    <div>
      {items.length === 0 ? (
        <p className="font-sans text-body-sm text-ink-muted">No documents match “{name}” yet. Files named or tagged with this person will appear here.</p>
      ) : (
        <ul className="lc-activity">
          {items.slice(0, 8).map(doc => (
            <li key={doc.id}>
              <span className="lc-when">{doc.updatedAt ? fmtDate(doc.updatedAt) : ''}</span>
              <span className="lc-what">
                <strong>{doc.name}</strong>
                <span>{doc.originalName !== doc.name ? doc.originalName : 'Document'}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4">
        <a className={buttonVariants({ variant: 'secondary', size: 'sm' })} href={`/documents?q=${encodeURIComponent(name)}`}>Open in Documents</a>
      </p>
    </div>
  );
}

function PersonRecordContent() {
  const { isAtLeast } = useAuth();
  const isManager = isAtLeast('manager');
  const dept = useDepartmentSwitch();
  const roster = useRoster(dept.param);
  const employees = roster.items;
  const params = useSearchParams();
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const raw = params.get('id');
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  });

  const active = useMemo(
    () => employees.filter(e => e.archived !== true).slice().sort((a, b) => fullName(a).localeCompare(fullName(b))),
    [employees],
  );
  // No explicit choice yet: the first active person (the memo below falls back to them).
  const employee = useMemo(
    () => employees.find(e => e.id === selectedId) ?? active[0] ?? null,
    [employees, selectedId, active],
  );

  const pick = (value: string) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    setSelectedId(n);
    const url = new URL(window.location.href);
    url.searchParams.set('id', String(n));
    window.history.replaceState(null, '', url.toString());
  };

  const audit = useApiList<AuditEntry>(
    employee ? `/api/audit?table=employees&record_id=${employee.id}&limit=50` : '/api/audit?table=employees&record_id=0&limit=50',
    undefined,
    { enabled: isManager && !!employee },
  );

  const options = useMemo(
    () => active.map(e => ({
      value: String(e.id),
      label: `${fullName(e)} · ${e.employee_id}`,
      description: [e.designation, e.section].filter(Boolean).join(' · ') || undefined,
      keywords: [e.employee_id, e.designation ?? '', e.section ?? ''],
    })),
    [active],
  );

  const sublineParts = employee
    ? [employee.designation, [employee.section, employee.department].filter(Boolean).join(', ')].filter(Boolean)
    : [];

  return (
    <div className="flex flex-col gap-4">
      {(dept.canSwitch || dept.pinnedDepartment) && (
        <div className="flex flex-wrap items-center gap-3" role="region" aria-label="Register">
          {dept.canSwitch ? (
            <Segmented<DepartmentView> label="Register" value={dept.active} onValueChange={dept.setActive} options={[{ value: 'Engineering', label: 'Engineering' }, { value: 'Mining', label: 'Mining' }]} />
          ) : (
            <StatusBadge tone="info">Mining register</StatusBadge>
          )}
        </div>
      )}

      {roster.loading && employees.length === 0 && !roster.error ? (
        <LoadingPulse label="Loading the register" />
      ) : roster.error && employees.length === 0 ? (
        <Notice tone="warning" title="The register could not be loaded" action={<Button size="sm" icon="refresh" onClick={() => { void roster.refetch(); }}>Try again</Button>}>
          {roster.error}
        </Notice>
      ) : !employee ? (
        <Notice tone="info" title="No people on this register yet">Add someone from the Employees register and their record will open here.</Notice>
      ) : (
        <div className="lc-wrap">
          <article className="lc-card" aria-label={`Record for ${fullName(employee)}`}>
            <div className="lc-corner" aria-hidden="true" />
            <p className="lc-eyebrow">Employees<span className="lc-sep">/</span>Person record</p>

            <div className="mt-2 flex flex-wrap items-end justify-between gap-4 pr-12">
              <div className="min-w-0">
                <h1 className="font-sans text-page font-medium tracking-tight text-ink">{fullName(employee)}</h1>
                {sublineParts.length > 0 && (
                  <p className="lc-subline">
                    {sublineParts[0]}
                    {sublineParts[1] ? <span className="lc-muted"> · {sublineParts[1]}</span> : null}
                  </p>
                )}
              </div>
              <a
                className={buttonVariants({ variant: 'primary', size: 'sm' })}
                href={`/employees?highlight=${encodeURIComponent(employee.employee_id)}&edit=${employee.id}`}
              >
                Edit record
              </a>
            </div>
            <div className="lc-finish" aria-hidden="true" />

            <div className="mt-5 max-w-md">
              <Combobox
                value={String(employee.id)}
                onValueChange={pick}
                options={options}
                placeholder="Choose a person"
                searchPlaceholder="Search name or mine number"
                emptyMessage="No one matches."
                aria-label="Show record for"
              />
              <p className="mt-2 font-sans text-caption text-ink-muted">Showing the record for {fullName(employee)}.</p>
            </div>

            <Tabs defaultValue="overview" className="mt-2">
              <TabsList aria-label="Record sections">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="activity">Activity</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
              </TabsList>

              <TabsContent value="overview">
                <h2 className="lc-h2">Key status</h2>
                <div className="lc-cells">
                  <div className="lc-cell"><span className="lc-k">Employment</span><span className="lc-v">{employee.archived ? 'Archived' : 'Active'}</span></div>
                  <div className="lc-cell"><span className="lc-k">Mine number</span><span className="lc-v">{employee.employee_id}</span></div>
                  <div className="lc-cell"><span className="lc-k">Section</span><span className="lc-v" title={employee.section || undefined}>{employee.section || '—'}</span></div>
                  <div className="lc-cell"><span className="lc-k">Designation</span><span className="lc-v" title={employee.designation || undefined}>{employee.designation || '—'}</span></div>
                </div>

                <h2 className="lc-h2">Person details</h2>
                <dl className="lc-details">
                  {employee.designation && <div><dt>Designation</dt><dd>{employee.designation}</dd></div>}
                  {employee.section && <div><dt>Section</dt><dd>{employee.section}</dd></div>}
                  {employee.department && <div><dt>Department</dt><dd>{employee.department}</dd></div>}
                  {employee.supervisor && <div><dt>Supervisor</dt><dd>{employee.supervisor}</dd></div>}
                  {employee.date_of_engagement && <div><dt>Start date</dt><dd>{fmtDate(employee.date_of_engagement)}</dd></div>}
                  {employee.employment_type && <div><dt>Employment type</dt><dd>{employee.employment_type === 'NEC' ? 'NEC' : 'Salaried'}</dd></div>}
                  {employee.grade && <div><dt>Grade</dt><dd>{employee.grade}</dd></div>}
                  {employee.discipline && <div><dt>Discipline</dt><dd>{employee.discipline}</dd></div>}
                  {employee.phone && <div><dt>Phone</dt><dd><PhoneLinks value={employee.phone} /></dd></div>}
                  {employee.email && <div><dt>Email</dt><dd><EmailLink email={employee.email} /></dd></div>}
                </dl>

                {isManager && (
                  <>
                    <h2 className="lc-h2">Recent activity</h2>
                    {audit.loading && audit.items.length === 0 && !audit.error ? (
                      <LoadingPulse compact label="Loading activity" />
                    ) : audit.error && audit.items.length === 0 ? (
                      <Notice tone="warning" title="Activity could not be loaded" action={<Button size="sm" icon="refresh" onClick={() => { void audit.refetch(); }}>Try again</Button>}>{audit.error}</Notice>
                    ) : audit.items.length === 0 ? (
                      <p className="font-sans text-body-sm text-ink-muted">No changes recorded yet. Changes made before the history was switched on are not listed.</p>
                    ) : (
                      <ActivityRows entries={audit.items.slice(0, 3)} />
                    )}
                  </>
                )}
              </TabsContent>

              <TabsContent value="activity">
                <h2 className="lc-h2">Activity</h2>
                {!isManager ? (
                  <p className="font-sans text-body-sm text-ink-muted">The change history is available to managers and above.</p>
                ) : audit.loading && audit.items.length === 0 && !audit.error ? (
                  <LoadingPulse compact label="Loading activity" />
                ) : audit.error && audit.items.length === 0 ? (
                  <Notice tone="warning" title="Activity could not be loaded" action={<Button size="sm" icon="refresh" onClick={() => { void audit.refetch(); }}>Try again</Button>}>{audit.error}</Notice>
                ) : audit.items.length === 0 ? (
                  <p className="font-sans text-body-sm text-ink-muted">No changes recorded yet. Changes made before the history was switched on are not listed.</p>
                ) : (
                  <ActivityRows entries={audit.items} />
                )}
              </TabsContent>

              <TabsContent value="documents">
                <h2 className="lc-h2">Documents</h2>
                <DocumentsTab employee={employee} />
              </TabsContent>
            </Tabs>

            <p className="mt-6 font-sans text-caption text-ink-subtle">Experimental module — the record above is live register data; editing happens in the Employees register.</p>
          </article>
        </div>
      )}
    </div>
  );
}

export default function PersonRecordPage() {
  return <AppShell migrated><Suspense fallback={null}><PersonRecordContent /></Suspense></AppShell>;
}
