// app/training/page.tsx — Training & Certification Register
'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/lib/auth-context';
import { todayLocal } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { DownloadButton, type DLColumn } from '@/components/shared/DownloadButton';
import { Button, Card, DataRegion, DataTable, EmptyState, IconButton, MetricGrid, MetricTile, Notice, PageHeader, Progress, SearchField, Select, StatusBadge, Tabs, TabsContent, TabsList, TabsTrigger, Toolbar, UpdatedCaption, sortRows, type Column, type SortState, type Tone, ZoomLink, BulkBar, useBulkSelection, rowId } from '@/components/ui-system';
import { useBulkDelete } from '@/lib/useBulkDelete';
import type { DataStatus } from '@/components/ui-system';
import type { Certification } from './types';
import { useTrainingData, deleteCertification } from './useTrainingData';
import { BulkCertificationForm } from './BulkCertificationForm';
import { CertificationDialog } from './CertificationDialog';
import { DaysLeft, STATUS_ORDER, StatusTag, complianceTone, daysUntilExpiry } from './certificationStatus';
import { attachIdNumbers, normalizeEmployeeId } from './calcTrainingBulk';
import { useEmployees } from '@/hooks/useLookups';
import { useConfirmDelete } from '@/lib/useConfirmDelete';

const ALL = '__all__';

const EXPORT_TITLE = 'Tech Edge Winder training & Certification register';
const dlCols: DLColumn[] = [
  { key: 'employee_id', label: 'Employee ID' }, { key: 'id_number', label: 'National ID' }, { key: 'employee_name', label: 'Employee Name' }, { key: 'department', label: 'Department' },
  { key: 'certification_name', label: 'Certification' }, { key: 'details', label: 'Training Details' }, { key: 'provider', label: 'Provider' },
  { key: 'trainers', label: 'Trainers' }, { key: 'venue', label: 'Venue' }, { key: 'start_date', label: 'Start Date' },
  { key: 'completion_date', label: 'Completion Date' }, { key: 'grade', label: 'Result' },
  { key: 'required_refresher', label: 'Refresher Required' }, { key: 'expiry_date', label: 'Expiry Date' }, { key: 'status', label: 'Status' },
];

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <Card padding="lg" className="flex flex-col gap-4"><h2 className="font-display text-title font-semibold text-ink">{title}</h2>{children}</Card>;
}

function TrainingContent() {
  const confirmDelete = useConfirmDelete();
  const { scope } = useAuth();
  const { certs, refreshers, compliance, loading, error, registerUnavailable, complianceUnavailable, refreshersUnavailable, updatedAt, fetchAll } = useTrainingData();
  const [tab, setTab] = useState('register');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [deptFilter, setDeptFilter] = useState(ALL);
  const [sort, setSort] = useState<SortState>(null);
  const [editing, setEditing] = useState<Certification | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  const depts = useMemo(() => [...new Set(certs.map(c => c.department).filter(Boolean))].sort(), [certs]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return certs
      .filter(c => statusFilter === ALL || c.status === statusFilter)
      .filter(c => deptFilter === ALL || c.department === deptFilter)
      .filter(c => !q || c.employee_name.toLowerCase().includes(q) || c.certification_name.toLowerCase().includes(q) || c.employee_id.toLowerCase().includes(q) || (c.provider ?? '').toLowerCase().includes(q) || (c.details ?? '').toLowerCase().includes(q) || (c.trainers ?? '').toLowerCase().includes(q) || (c.venue ?? '').toLowerCase().includes(q) || (c.grade ?? '').toLowerCase().includes(q))
      .sort((a, b) => (STATUS_ORDER[b.status] ?? 0) - (STATUS_ORDER[a.status] ?? 0));
  }, [certs, statusFilter, deptFilter, search]);
  const rows = useMemo(() => sortRows(filtered, sort, (c, id) => (id === 'expiry_date' ? c.expiry_date ?? '' : id === 'status' ? STATUS_ORDER[c.status] ?? 0 : String(c[id as keyof Certification] ?? '').toLowerCase())), [filtered, sort]);
  const bulk = useBulkSelection(certs, filtered, rowId);
  const { confirmBulkDelete, deleting } = useBulkDelete();
  const removeMany = () => void confirmBulkDelete({
    title: `Delete ${bulk.chosen.length} ${bulk.chosen.length === 1 ? 'certification' : 'certifications'}?`,
    message: 'They go to Recently deleted, where a manager can put each one back exactly as it was.',
    ids: bulk.chosen.map(r => r.id), run: id => deleteCertification(String(id)), singular: 'certification', plural: 'certifications',
    after: async () => { bulk.clear(); await fetchAll(); },
  });
  const listCalm = JSON.stringify([search, statusFilter, deptFilter, sort]);
  const counts = useMemo(() => ({ total: certs.length, valid: certs.filter(c => c.status === 'Valid').length, expired: certs.filter(c => c.status === 'Expired').length, dueSoon: certs.filter(c => c.status === 'Due Soon').length }), [certs]);
  const expiring = useMemo(() => certs.filter(c => c.expiry_date != null && daysUntilExpiry(c.expiry_date) >= 0 && daysUntilExpiry(c.expiry_date) <= 90).sort((a, b) => daysUntilExpiry(a.expiry_date) - daysUntilExpiry(b.expiry_date)), [certs]);
  const deptCompliance = useMemo(() => {
    const map = new Map<string, { total: number; expired: number }>();
    certs.forEach(c => { const d = c.department || 'Unknown'; const ex = map.get(d) ?? { total: 0, expired: 0 }; map.set(d, { total: ex.total + 1, expired: ex.expired + (c.status === 'Expired' ? 1 : 0) }); });
    return [...map.entries()].map(([dept, { total, expired }]) => ({ dept, total, expired, pct: total > 0 ? Math.round(((total - expired) / total) * 100) : 100 })).sort((a, b) => a.pct - b.pct);
  }, [certs]);

  const openEditor = (cert: Certification | null) => { setEditing(cert); setDialogOpen(true); };
  const remove = async (cert: Certification) => {
    await confirmDelete({ title: `Delete ${cert.certification_name}?`, message: `This removes the certification for ${cert.employee_name}. It cannot be undone.`, what: 'The the certification', run: async () => { await deleteCertification(cert.id); }, done: 'The certification was deleted.', after: () => fetchAll(true) });
  };

  const registerStatus: DataStatus = loading ? 'loading' : registerUnavailable ? 'error' : filtered.length === 0 ? 'empty' : 'ready';
  const unavailable = (flag: boolean) => !loading && flag;
  const hasFilters = !!search || statusFilter !== ALL || deptFilter !== ALL;

  const employees = useEmployees();
  // The national ID comes from the live register on every render - shown
  // on screen and in downloads, but never stored on the record. Later register
  // changes show here while the frozen at-training snapshot stays untouched.
  const idNumberOf = (employeeId: string) => {
    const found = employees.find(e => normalizeEmployeeId(e.employee_id) === normalizeEmployeeId(employeeId));
    return found?.id_number != null ? String(found.id_number) : '';
  };
  const withIds = (rows: Certification[]) => attachIdNumbers(rows, idNumberOf);
  const COLUMNS: Column<Certification>[] = [
    { id: 'employee_name', header: 'Employee', sortable: true, sticky: true, cell: c => <span>{c.employee_name}<span className="block text-caption font-normal text-ink-muted">{[c.department, c.employee_id, idNumberOf(c.employee_id) ? `ID ${idNumberOf(c.employee_id)}` : ''].filter(Boolean).join(' · ')}</span></span> },
    { id: 'certification_name', header: 'Certification', sortable: true, cell: c => <span>{c.certification_name}{([c.provider, c.completion_date || c.training_date, c.grade].some(Boolean)) && <span className="block text-caption text-ink-muted">{[c.provider, (c.completion_date || c.training_date) ? `completed ${c.completion_date || c.training_date}` : '', c.grade].filter(Boolean).join(' · ')}</span>}{c.details && <span className="block text-caption text-ink-muted">{c.details}</span>}{c.trainers && <span className="block text-caption text-ink-muted">Trainers: {c.trainers}</span>}{c.venue && <span className="block text-caption text-ink-muted">Venue: {c.venue}</span>}{c.required_refresher && <span className="block text-caption text-ink-muted">Refresher: {c.required_refresher}</span>}{c.group_evidence_url && <span className="block text-caption text-ink-muted">Group evidence on file</span>}</span> },
    { id: 'expiry_date', header: 'Expiry', sortable: true, cell: c => <span><span className="tabular whitespace-nowrap">{c.expiry_date ? formatDate(c.expiry_date) : 'Does not expire'}</span><span className="block"><DaysLeft expiry={c.expiry_date} /></span></span> },
    { id: 'status', header: 'Status', sortable: true, cell: c => <StatusTag status={c.status} /> },
    { id: 'certificate', header: 'Certificate', hideBelow: 'md', cell: c => (c.certificate_url ? <a href={c.certificate_url} target="_blank" rel="noreferrer" className="focus-ring rounded-xs text-action underline underline-offset-2">Open file</a> : <span className="text-ink-muted">None</span>) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[{ label: 'Safety and compliance' }, { label: 'Training' }]}
        title="Training"
        description={scope ? `Employee qualifications, expiry dates and compliance — showing ${scope} only.` : 'Employee qualifications, expiry dates and compliance.'}
        actions={(
          <>
            <Button variant="secondary" icon="plus" onClick={() => setBulkOpen(true)}>Bulk entry</Button>
            <ZoomLink zoomId="training:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openEditor(null)}>Add certification</Button></ZoomLink>
          </>
        )}
      />

      {error && <Notice tone="danger" title="Something went wrong" action={<Button size="sm" icon="refresh" pending={loading} disabled={loading} onClick={() => void fetchAll()}>Retry</Button>}>{error}</Notice>}

      <MetricGrid compact>
        <MetricTile compact label="Certifications" value={counts.total} loading={loading} unavailable={unavailable(registerUnavailable)} />
        <MetricTile compact label="Compliance" tone={complianceTone(compliance.compliance_rate)} value={`${compliance.compliance_rate}%`} loading={loading} unavailable={unavailable(complianceUnavailable)} />
        <MetricTile compact label="Valid" tone="success" value={counts.valid} loading={loading} unavailable={unavailable(registerUnavailable)} />
        <MetricTile compact label="Due soon" tone="warning" value={counts.dueSoon} loading={loading} unavailable={unavailable(registerUnavailable)} />
        <MetricTile compact label="Expired" tone="danger" value={counts.expired} loading={loading} unavailable={unavailable(registerUnavailable)} />
      </MetricGrid>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Training views">
          <TabsTrigger value="register" icon="training">Certification register</TabsTrigger>
          <TabsTrigger value="refreshers" icon="due-soon">Refreshers due</TabsTrigger>
          <TabsTrigger value="analytics" icon="analytics">Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="register" className="mt-5 flex flex-col gap-4">
          <Toolbar filtered={hasFilters}
            trailing={<DownloadButton data={withIds(certs) as unknown as Record<string, unknown>[]} columns={dlCols} filename={`TechEdge_Winder_Training_Certification_Register_${todayLocal()}`} title={EXPORT_TITLE} />}
          >
            <SearchField value={search} onValueChange={setSearch} placeholder="Search employee, certification or ID" wrapperClassName="min-w-56 max-w-md flex-1" />
            <Select className="w-44" aria-label="Filter by status" value={statusFilter} onValueChange={setStatusFilter} options={[{ value: ALL, label: 'All statuses' }, { value: 'Valid', label: 'Valid' }, { value: 'Due Soon', label: 'Due soon' }, { value: 'Expired', label: 'Expired' }]} />
            <Select className="w-48" aria-label="Filter by department" value={deptFilter} onValueChange={setDeptFilter} options={[{ value: ALL, label: 'All departments' }, ...depts.map(d => ({ value: d, label: d }))]} />
          </Toolbar>
          <BulkBar {...bulk.bar} actions={<><DownloadButton size="sm" label="Download selected" data={withIds(bulk.chosen) as unknown as Record<string, unknown>[]} columns={dlCols} filename={`TechEdge_Winder_Training_Certification_Register_${todayLocal()}`} title={EXPORT_TITLE} /><Button size="sm" variant="danger" icon="delete" pending={deleting} onClick={removeMany}>Delete selected</Button></>} />
          <DataRegion
            status={registerStatus}
            subject="certifications"
            error="The certification register could not be loaded."
            onRetry={() => fetchAll()}
            empty={hasFilters
              ? <EmptyState icon="search" title="No certifications match" description="Try a different search or filter." action={<Button onClick={() => { setSearch(''); setStatusFilter(ALL); setDeptFilter(ALL); }}>Clear filters</Button>} />
              : scope ? <EmptyState icon="training" title={`No ${scope} certifications yet`} description="Add the first certification to start tracking expiry dates." action={<ZoomLink zoomId="training:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openEditor(null)}>Add certification</Button></ZoomLink>} /> : <EmptyState icon="training" title="No certifications yet" description="Add the first certification to start tracking expiry dates." action={<ZoomLink zoomId="training:new" className="inline-block"><Button variant="primary" icon="plus" onClick={() => openEditor(null)}>Add certification</Button></ZoomLink>} />}
          >
            <p className="font-sans text-caption text-ink-muted">{filtered.length} of {certs.length} certifications<UpdatedCaption at={updatedAt} /></p>
            <DataTable {...bulk.table} rowSelectLabel={r => `Select ${r.certification_name} for ${r.employee_name}`}
              caption="Certification register"
              stillKey={listCalm}
              rows={rows}
              columns={COLUMNS}
              getRowId={c => String(c.id)}
              sort={sort}
              onSortChange={setSort}
              onRowActivate={openEditor}
              rowActions={c => (
                <span className="inline-flex gap-1">
                  <IconButton icon="edit" label={`Edit ${c.certification_name} for ${c.employee_name}`} size="sm" onClick={() => openEditor(c)} />
                  <IconButton icon="delete" label={`Delete ${c.certification_name} for ${c.employee_name}`} size="sm" variant="danger" onClick={() => remove(c)} />
                </span>
              )}
            />
          </DataRegion>
        </TabsContent>

        <TabsContent value="refreshers" className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel title="Refresher courses required">
            {refreshersUnavailable ? <Notice tone="warning" title="Refresher data is unavailable" action={<Button size="sm" onClick={() => fetchAll()}>Try again</Button>} />
              : refreshers.length === 0 ? <EmptyState icon="valid" title="No refreshers overdue" />
              : refreshers.map(({ refresher, employees_due }) => {
                const tone: Tone = employees_due > 5 ? 'danger' : employees_due > 2 ? 'warning' : 'neutral';
                return (
                  <div key={refresher} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-3"><span className="font-sans text-body text-ink">{refresher}</span><StatusBadge tone={tone}>{employees_due} {employees_due === 1 ? 'employee' : 'employees'}</StatusBadge></div>
                    <Progress value={Math.min(employees_due * 10, 100)} label={`${refresher}: ${employees_due} due`} />
                  </div>
                );
              })}
          </Panel>
          <Panel title="Expiring in 90 days">
            {registerUnavailable ? <Notice tone="warning" title="Certification data is unavailable" action={<Button size="sm" onClick={() => fetchAll()}>Try again</Button>} />
              : expiring.length === 0 ? <EmptyState icon="valid" title="Nothing expiring in the next 90 days" />
              : (
                <ul className="flex flex-col divide-y divide-line-subtle">
                  {expiring.slice(0, 8).map(c => (
                    <li key={String(c.id)} className="flex items-center gap-3 py-2.5">
                      <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-control bg-warning-soft font-sans text-label font-semibold text-warning tabular">{daysUntilExpiry(c.expiry_date)}d</span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-sans text-label font-medium text-ink">{c.employee_name}</span><span className="block truncate font-sans text-caption text-ink-muted">{c.certification_name}</span></span>
                      <span className="shrink-0 font-sans text-caption text-ink-muted tabular">{formatDate(c.expiry_date)}</span>
                    </li>
                  ))}
                </ul>
              )}
          </Panel>
        </TabsContent>

        <TabsContent value="analytics" className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel title="Compliance by department">
            {registerUnavailable ? <Notice tone="warning" title="Certification data is unavailable" action={<Button size="sm" onClick={() => fetchAll()}>Try again</Button>} />
              : deptCompliance.length === 0 ? <EmptyState icon="analytics" title={scope ? `No ${scope} data yet` : 'No data yet'} description="Add certifications first." />
              : deptCompliance.map(({ dept, pct, total, expired }) => (
                <div key={dept} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-3 font-sans text-body-sm"><span className="text-ink">{dept}</span><span className="text-ink-muted">{expired > 0 ? `${expired} expired of ${total}` : `${total} total`} · <strong className={`font-semibold ${complianceTone(pct) === 'success' ? 'text-success' : complianceTone(pct) === 'warning' ? 'text-warning' : 'text-danger'}`}>{pct}%</strong></span></div>
                  <Progress value={pct} label={`${dept} compliance`} />
                </div>
              ))}
          </Panel>
          <Panel title="Status distribution">
            {registerUnavailable ? <Notice tone="warning" title="Certification data is unavailable" action={<Button size="sm" onClick={() => fetchAll()}>Try again</Button>} /> : (
              <>
                <ul className="flex flex-col gap-2">
                  {([['Valid', counts.valid], ['Due Soon', counts.dueSoon], ['Expired', counts.expired]] as const).map(([status, count]) => (
                    <li key={status} className="flex items-center justify-between rounded-control border border-line-subtle bg-surface-subtle px-3.5 py-3">
                      <StatusTag status={status} />
                      <span className="font-sans text-body tabular"><strong className="font-semibold text-ink">{count}</strong><span className="ml-3 text-ink-muted">{counts.total > 0 ? `${Math.round((count / counts.total) * 100)}%` : 'None'}</span></span>
                    </li>
                  ))}
                </ul>
                {complianceUnavailable ? <Notice tone="warning" title="The compliance report is unavailable" /> : (
                  <div className="rounded-control border border-line-subtle p-4">
                    <p className="font-display text-title font-semibold text-ink">Overall compliance: {compliance.compliance_rate}%</p>
                    <p className="mt-0.5 font-sans text-body-sm text-ink-muted">{compliance.total_tracked} certifications tracked, {compliance.non_compliant} expired.</p>
                    <Progress value={compliance.compliance_rate} label="Overall compliance" className="mt-2" />
                  </div>
                )}
              </>
            )}
          </Panel>
        </TabsContent>
      </Tabs>

      <CertificationDialog cert={editing} open={dialogOpen} onOpenChange={setDialogOpen} onSaved={() => fetchAll(true)} />
      <BulkCertificationForm open={bulkOpen} onOpenChange={setBulkOpen} onCreated={() => fetchAll(true)} certs={certs} />
    </div>
  );
}

export default function TrainingPage() {
  return <AppShell migrated><TrainingContent /></AppShell>;
}
