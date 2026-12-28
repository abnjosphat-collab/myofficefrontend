// app/staff-requisitions/page.tsx — Staff requisitions (Annoyances): the
// Pickstone Peerless Mine Staff Requisition Form as a register. Prepare a
// draft, print it for the paper signature round (H.O.S, H.O.D, H.R.M, G.M),
// record who signed on paper and when with the scan filed in Documents, and
// preserve the G.M. decision. MyOffice reference SRF-YYYY-NNNN is the
// individual request; the controlled template number belongs to the form.
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, DataRegion, EmptyState, Field, Input, Notice, PageHeader, SearchField, Select, StatusBadge, Textarea, deriveDataStatus } from '@/components/ui-system';
import { AppShell } from '@/components/app-shell';
import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import { todayLocal } from '@/lib/dates';
import { formatDate } from '@/lib/format';
import { uploadDocument } from '@/app/documents/useDocumentsData';
import { useEmployees, useLookupList } from '@/hooks/useLookups';
import { printStaffRequisition, type StaffRequisitionDetail } from './printStaffRequisition';
import {
  SIGNATURE_ROLES, blankBudgetRow, blankRequestedRow, blankSignature, isRecorded, parseCount,
  signatureProgress, suggestedVacancies, vacancyDiscrepancy, validateForIssue,
  type BudgetRow, type RequestedRow, type SignatureRole, type SignatureRow,
} from './staffRequisitionsLogic';

interface StaffRow {
  id: string; staffRef: string; requestDate: string; department: string; costCentre: string;
  justification: string; status: string; gmDecision: string | null; version: number; updatedAt: string;
  signatures: Record<SignatureRole, SignatureRow>;
}

const fromBackend = (d: Record<string, unknown>): StaffRow => {
  const sig = (role: SignatureRole): SignatureRow => ({
    name: String(d[`${role}_name`] ?? ''),
    signedDate: String(d[`${role}_signed_date`] ?? ''),
    evidenceRef: String(d[`${role}_evidence_ref`] ?? ''),
    evidenceDocumentId: (d[`${role}_evidence_document_id`] as number | null) ?? null,
  });
  return {
    id: String(d.id), staffRef: String(d.staff_ref ?? ''), requestDate: String(d.request_date ?? ''),
    department: String(d.department ?? ''), costCentre: String(d.cost_centre ?? ''),
    justification: String(d.justification ?? ''), status: String(d.status ?? 'draft'),
    gmDecision: (d.gm_decision as string | null) ?? null, version: Number(d.version ?? 1),
    updatedAt: String(d.updated_at ?? ''),
    signatures: { hos: sig('hos'), hod: sig('hod'), hrm: sig('hrm'), gm: sig('gm') },
  };
};

const decisionBadge = (d: string | null) => d === 'authorised'
  ? <StatusBadge tone="success">Authorised</StatusBadge>
  : d === 'not_authorised' ? <StatusBadge tone="danger">Not authorised</StatusBadge>
    : <StatusBadge>Undecided</StatusBadge>;

export default function StaffRequisitionsPage() {
  const [view, setView] = useState<'register' | 'capture'>('register');
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [decisionFilter, setDecisionFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (departmentFilter !== 'all') params.set('department', departmentFilter);
    if (decisionFilter !== 'all') params.set('decision', decisionFilter);
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    const qs = params.toString();
    return qs ? `/api/staff-requisitions?${qs}` : '/api/staff-requisitions';
  }, [search, departmentFilter, decisionFilter, dateFrom, dateTo]);
  const list = useApiList<Record<string, unknown>, StaffRow>(query, fromBackend);
  const departments = useLookupList('departments');
  const employees = useEmployees();
  const designations = useMemo(() => [...new Set(employees.map(e => (e.designation as string) ?? '').filter(Boolean))].sort(), [employees]);

  const rows = list.items;
  const loadStatus = deriveDataStatus({ loaded: list.loaded, loading: list.loading, errorStatus: list.errorStatus, error: list.error, count: rows.length });

  const openCapture = (id: string | null) => { setSelectedId(id); setView('capture'); };
  const printRow = async (row: StaffRow) => {
    try {
      const detail = await api.get<StaffRequisitionDetail>(`/api/staff-requisitions/${row.id}`);
      printStaffRequisition(detail);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'The request could not be loaded for printing.'); }
  };

  if (view === 'capture') {
    return (
      <AppShell migrated>
        <CaptureForm
          id={selectedId} departments={departments} designations={designations}
          onBack={() => { setView('register'); void list.refetch(); }}
        />
      </AppShell>
    );
  }

  return (
    <AppShell migrated>
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Staff requisitions"
        description="Vacant-position requests on the controlled Staff Requisition Form."
        meta="Prepare, print for the paper signature round, record who signed and the G.M. decision."
        actions={<Button variant="primary" icon="plus" onClick={() => openCapture(null)}>New request</Button>}
      />
      <div className="flex flex-wrap items-end gap-3">
        <SearchField value={search} onValueChange={setSearch} placeholder="Search reference, position or department" wrapperClassName="min-w-64 flex-1" />
        <Field label="Department" className="w-44"><Select aria-label="Department" value={departmentFilter} onValueChange={setDepartmentFilter} options={[{ value: 'all', label: 'All departments' }, ...departments.map(d => ({ value: d, label: d }))]} /></Field>
        <Field label="Recorded decision" className="w-44"><Select aria-label="Recorded decision" value={decisionFilter} onValueChange={setDecisionFilter} options={[{ value: 'all', label: 'All decisions' }, { value: 'authorised', label: 'Authorised' }, { value: 'not_authorised', label: 'Not authorised' }, { value: 'undecided', label: 'Undecided' }]} /></Field>
        <Field label="From" className="w-40"><Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></Field>
        <Field label="To" className="w-40"><Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></Field>
      </div>
      <DataRegion
        status={loadStatus} subject="staff requisitions" error={list.error}
        onRetry={() => void list.refetch()}
        empty={<EmptyState icon="analytics" title="No staff requisitions" description="Nothing matches the current search and filters. New request prepares a staffing request on the controlled form." action={<Button variant="primary" icon="plus" onClick={() => openCapture(null)}>New request</Button>} />}
      >
          <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
            {rows.map((row: StaffRow) => (
              <li key={row.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openCapture(row.id)}>
                  <p className="font-sans text-body font-medium text-ink">{row.staffRef} <span className="font-normal text-ink-muted">· {formatDate(row.requestDate)} · {row.department || '—'}{row.costCentre ? ` · ${row.costCentre}` : ''}</span></p>
                  <p className="font-sans text-caption text-ink-muted">{signatureProgress(row.signatures)} of 4 signed{row.gmDecision ? '' : ' · G.M. undecided'}</p>
                </button>
                <StatusBadge tone={row.status === 'issued' ? 'info' : 'neutral'}>{row.status === 'issued' ? 'Issued' : 'Draft'}</StatusBadge>
                {decisionBadge(row.gmDecision)}
                <Button size="sm" variant="secondary" icon="print" onClick={() => void printRow(row)}>Print</Button>
              </li>
            ))}
          </ul>
      </DataRegion>
      {loadStatus === 'ready' && <p className="font-sans text-caption text-ink-faint">References are MyOffice numbers (SRF-…); the controlled template number prints on the form itself.</p>}
    </div>
    </AppShell>
  );
}

interface CaptureState {
  id: string | null;
  staffRef: string;
  version: number;
  status: string;
  requestDate: string;
  department: string;
  costCentre: string;
  justification: string;
  budgetRows: BudgetRow[];
  requestedRows: RequestedRow[];
  signatures: Record<SignatureRole, SignatureRow>;
  gmDecision: '' | 'authorised' | 'not_authorised';
}

const blankCapture = (): CaptureState => ({
  id: null, staffRef: '', version: 1, status: 'draft',
  requestDate: todayLocal(), department: '', costCentre: '', justification: '',
  budgetRows: [blankBudgetRow()], requestedRows: [blankRequestedRow()],
  signatures: { hos: blankSignature(), hod: blankSignature(), hrm: blankSignature(), gm: blankSignature() },
  gmDecision: '',
});

function CaptureForm({ id, departments, designations, onBack }: {
  id: string | null;
  departments: string[];
  designations: string[];
  onBack: () => void;
}) {
  const [form, setForm] = useState<CaptureState>(blankCapture);
  const [existing, setExisting] = useState<CaptureState | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadingRole, setUploadingRole] = useState<SignatureRole | null>(null);
  const [signedVersion, setSignedVersion] = useState<number | null>(null);

  const set = (patch: Partial<CaptureState>) => setForm(f => ({ ...f, ...patch }));
  const setBudget = (i: number, patch: Partial<BudgetRow>) => setForm(f => ({ ...f, budgetRows: f.budgetRows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const setRequested = (i: number, patch: Partial<RequestedRow>) => setForm(f => ({ ...f, requestedRows: f.requestedRows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const setSignature = (role: SignatureRole, patch: Partial<SignatureRow>) => setForm(f => ({ ...f, signatures: { ...f.signatures, [role]: { ...f.signatures[role], ...patch } } }));

  const applyDetail = (d: StaffRequisitionDetail & Record<string, unknown>) => {
    const row = fromBackend(d);
    const next: CaptureState = {
      id: row.id, staffRef: row.staffRef, version: row.version, status: row.status,
      requestDate: row.requestDate, department: row.department, costCentre: row.costCentre,
      justification: row.justification,
      budgetRows: (d.budget_lines ?? []).length ? (d.budget_lines as Record<string, unknown>[]).map(l => ({
        position: String(l.position ?? ''), budgeted: l.budgeted === null ? '' : String(l.budgeted),
        employed: l.employed === null ? '' : String(l.employed), vacancies: l.vacancies === null ? '' : String(l.vacancies),
      })) : [blankBudgetRow()],
      requestedRows: (d.requested_lines ?? []).length ? (d.requested_lines as Record<string, unknown>[]).map(l => ({
        position: String(l.position ?? ''), people: l.people_count === null ? '' : String(l.people_count),
        jobGrade: String(l.job_grade ?? ''), startDate: String(l.start_date ?? '').slice(0, 10),
        endDate: String(l.end_date ?? '').slice(0, 10),
        onApprovedBudget: l.on_approved_budget === null ? '' : l.on_approved_budget ? 'yes' : 'no',
        kind: (String(l.kind ?? '') === 'NR' || String(l.kind ?? '') === 'AP') ? String(l.kind) as 'NR' | 'AP' : '',
      })) : [blankRequestedRow()],
      signatures: row.signatures,
      gmDecision: row.gmDecision === 'authorised' || row.gmDecision === 'not_authorised' ? row.gmDecision : '',
    };
    setForm(next);
    setExisting(next);
    if (Object.values(next.signatures).some(s => isRecorded(s))) {
      setSignedVersion(prev => prev ?? next.version);
    }
  };

  const reload = async () => {
    if (!id) return;
    setLoading(true); setLoadError(null);
    try {
      const detail = await api.get<StaffRequisitionDetail>(`/api/staff-requisitions/${id}`);
      applyDetail(detail as StaffRequisitionDetail & Record<string, unknown>);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'The request could not be loaded.');
    } finally { setLoading(false); }
  };

  // Load once on mount for an existing request.
  const loadStarted = useRef(false);
  useEffect(() => {
    if (id && !loadStarted.current) {
      loadStarted.current = true;
      void reload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const payload = (status?: string) => ({
    request_date: form.requestDate,
    department: form.department.trim(),
    cost_centre: form.costCentre.trim(),
    justification: form.justification,
    ...(status ? { status } : {}),
    ...(form.gmDecision ? { gm_decision: form.gmDecision } : {}),
    signatures: Object.fromEntries(SIGNATURE_ROLES.map(r => {
      const s = form.signatures[r.key];
      return [r.key, { name: s.name.trim(), signed_date: s.signedDate || null, evidence_ref: s.evidenceRef.trim(), evidence_document_id: s.evidenceDocumentId }];
    })),
    budget_lines: form.budgetRows
      .filter(r => r.position.trim() || r.budgeted.trim() || r.employed.trim() || r.vacancies.trim())
      .map(r => ({ position: r.position.trim(), budgeted: parseCount(r.budgeted), employed: parseCount(r.employed), vacancies: parseCount(r.vacancies) })),
    requested_lines: form.requestedRows
      .filter(r => r.position.trim() || r.people.trim() || r.jobGrade.trim() || r.startDate || r.endDate)
      .map(r => ({
        position: r.position.trim(), people_count: parseCount(r.people), job_grade: r.jobGrade.trim(),
        start_date: r.startDate || null, end_date: r.endDate || null,
        on_approved_budget: r.onApprovedBudget === '' ? null : r.onApprovedBudget === 'yes',
        kind: r.kind,
      })),
    ...(form.id ? { expected_version: form.version } : {}),
  });

  const save = async (status?: string): Promise<StaffRequisitionDetail | null> => {
    setBusy(true);
    try {
      const body = payload(status);
      const saved = form.id
        ? await api.patch<StaffRequisitionDetail>(`/api/staff-requisitions/${form.id}`, body)
        : await api.post<StaffRequisitionDetail>('/api/staff-requisitions', body);
      applyDetail(saved as StaffRequisitionDetail & Record<string, unknown>);
      return saved;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The request could not be saved.');
      return null;
    } finally { setBusy(false); }
  };

  const issue = async () => {
    const errors = validateForIssue(form);
    if (errors.length) { toast.error(errors.join(' ')); return; }
    const saved = await save('issued');
    if (saved) { toast.success('Issued — print it for the signature round.'); printStaffRequisition(saved); }
  };

  const attachScan = async (role: SignatureRole, file: File | null) => {
    if (!file) return;
    setUploadingRole(role);
    try {
      const data = new FormData();
      data.append('file', file);
      const receipt = await uploadDocument(data);
      const doc = receipt.doc as unknown as Record<string, unknown>;
      const docId = Number(doc.id);
      setSignature(role, { evidenceRef: String(doc.name ?? file.name), evidenceDocumentId: Number.isFinite(docId) && docId > 0 ? docId : null });
      toast.success('Signed scan filed in Documents.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The scan could not be filed.');
    } finally { setUploadingRole(null); }
  };

  const printCurrent = async () => {
    if (!form.id) {
      const saved = await save();
      if (saved) printStaffRequisition(saved);
      return;
    }
    const saved = await save();
    if (saved) printStaffRequisition(saved);
  };

  if (loading) return <Notice tone="info" title="Loading request">Reading the saved request…</Notice>;
  if (loadError) return <Notice tone="danger" title="Request could not be loaded" action={<Button size="sm" onClick={() => void reload()}>Try again</Button>}>{loadError}</Notice>;

  const locked = (role: SignatureRole, field: keyof SignatureRow) => Boolean(existing?.signatures[role][field]) || (existing?.signatures[role][field] === 0);
  const gmLocked = Boolean(existing?.gmDecision);
  const positionHints = designations;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={form.id ? `Staff requisition ${form.staffRef}` : 'New staff requisition'}
        description="Controlled form Staff Requisition (BMS-SDS-HRM/SOP-01/FRM-01 Rev 01)."
        meta={form.id ? `Version ${form.version} · ${form.status === 'issued' ? 'Issued' : 'Draft'}` : 'Draft — the MyOffice reference is generated when saved.'}
        actions={<Button variant="secondary" onClick={onBack}>Back to register</Button>}
      />
      <section className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-3">
        <Field label="Date" required><Input type="date" value={form.requestDate} onChange={e => set({ requestDate: e.target.value })} /></Field>
        <Field label="Department" required>
          <Input value={form.department} onChange={e => set({ department: e.target.value })} list="staff-req-departments" placeholder="Department" />
          <datalist id="staff-req-departments">{departments.map(d => <option key={d} value={d} />)}</datalist>
        </Field>
        <Field label="Cost Centre"><Input value={form.costCentre} onChange={e => set({ costCentre: e.target.value })} placeholder="Optional" /></Field>
      </section>

      <section className="rounded-card border border-line bg-surface p-4">
        <h2 className="font-sans text-h3">Budget information</h2>
        <p className="mb-3 font-sans text-caption text-ink-muted">Please indicate budget status for the required positions. Leave a count blank when it is not known — blank is not zero.</p>
        <datalist id="staff-req-positions">{positionHints.map(p => <option key={p} value={p} />)}</datalist>
        <div className="flex flex-col gap-3">
          {form.budgetRows.map((row, i) => {
            const suggestion = suggestedVacancies(row.budgeted, row.employed);
            const discrepancy = vacancyDiscrepancy(row);
            return (
              <div key={i} className="grid gap-2 rounded-card border border-line p-3 sm:grid-cols-[1fr_10rem_10rem_10rem_auto]">
                <Field label={`Position ${i + 1}`}><Input value={row.position} onChange={e => setBudget(i, { position: e.target.value })} list="staff-req-positions" placeholder="Job title" /></Field>
                <Field label="Budgeted (per job title)"><Input inputMode="numeric" value={row.budgeted} onChange={e => setBudget(i, { budgeted: e.target.value })} placeholder="e.g. 6" /></Field>
                <Field label="People employed"><Input inputMode="numeric" value={row.employed} onChange={e => setBudget(i, { employed: e.target.value })} placeholder="e.g. 5" /></Field>
                <Field label="Current vacancies"><Input inputMode="numeric" value={row.vacancies} onChange={e => setBudget(i, { vacancies: e.target.value })} placeholder={suggestion !== null ? `Suggested ${suggestion}` : 'Blank if unknown'} /></Field>
                <div className="flex items-end gap-1 pb-1">
                  {suggestion !== null && !row.vacancies.trim() && <Button size="sm" variant="ghost" onClick={() => setBudget(i, { vacancies: String(suggestion) })}>Use suggested {suggestion}</Button>}
                  <Button size="sm" variant="ghost" onClick={() => set({ budgetRows: form.budgetRows.filter((_, j) => j !== i) })}>Remove</Button>
                </div>
                {discrepancy && <p className="font-sans text-caption text-warning sm:col-span-5">Recorded vacancies differ from budgeted − employed — check before issuing.</p>}
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ budgetRows: [...form.budgetRows, blankBudgetRow()] })}>Add budget line</Button>
        </div>
      </section>
      {/* requested + justification + signatures render below */}
      <RequestedSection form={form} setRequested={setRequested} set={set} />
      <SignatureSection form={form} signedVersion={signedVersion} locked={locked} gmLocked={gmLocked} setSignature={setSignature} set={set} uploadingRole={uploadingRole} attachScan={attachScan} />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} pending={busy} onClick={() => void save().then(s => { if (s) toast.success('Draft saved.'); })}>Save draft</Button>
        {form.status !== 'issued' && <Button variant="secondary" disabled={busy} onClick={() => void issue()}>Issue &amp; print</Button>}
        <Button variant="secondary" icon="print" disabled={busy} onClick={() => void printCurrent()}>Print / Save as PDF</Button>
      </div>
    </div>
  );
}

function RequestedSection({ form, setRequested, set }: {
  form: CaptureState;
  setRequested: (i: number, patch: Partial<RequestedRow>) => void;
  set: (patch: Partial<CaptureState>) => void;
}) {
  const reuseBudgetPosition = (position: string) => {
    set({ requestedRows: [...form.requestedRows.filter(r => r.position.trim() || r.people.trim()), { ...blankRequestedRow(), position }] });
  };
  return (
    <section className="flex flex-col gap-4">
      <section className="rounded-card border border-line bg-surface p-4">
        <h2 className="font-sans text-h3">Requested vacant position/s</h2>
        <p className="mb-3 font-sans text-caption text-ink-muted">N.R — Numerical Replacement · A.P — Additional Position. Positions without a budget row are valid to capture.</p>
        <div className="flex flex-col gap-3">
          {form.requestedRows.map((row, i) => (
            <div key={i} className="grid gap-2 rounded-card border border-line p-3 lg:grid-cols-[1fr_8rem_9rem_10rem_10rem_11rem_9rem_auto]">
              <Field label={`Position ${i + 1}`}><Input value={row.position} onChange={e => setRequested(i, { position: e.target.value })} list="staff-req-positions" placeholder="Job title" /></Field>
              <Field label="No of people"><Input inputMode="numeric" value={row.people} onChange={e => setRequested(i, { people: e.target.value })} placeholder="e.g. 1" /></Field>
              <Field label="Job grade"><Input value={row.jobGrade} onChange={e => setRequested(i, { jobGrade: e.target.value })} placeholder="As entered" /></Field>
              <Field label="Start date"><Input type="date" value={row.startDate} onChange={e => setRequested(i, { startDate: e.target.value })} /></Field>
              <Field label="End date (optional)"><Input type="date" value={row.endDate} onChange={e => setRequested(i, { endDate: e.target.value })} /></Field>
              <Field label="On approved budget"><Select aria-label={`On approved budget line ${i + 1}`} value={row.onApprovedBudget} onValueChange={v => setRequested(i, { onApprovedBudget: v as RequestedRow['onApprovedBudget'] })} options={[{ value: '', label: '—' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} /></Field>
              <Field label="N.R / A.P"><Select aria-label={`Kind line ${i + 1}`} value={row.kind} onValueChange={v => setRequested(i, { kind: v as RequestedRow['kind'] })} options={[{ value: '', label: '—' }, { value: 'NR', label: 'N.R' }, { value: 'AP', label: 'A.P' }]} /></Field>
              <div className="flex items-end pb-1">
                <Button size="sm" variant="ghost" onClick={() => set({ requestedRows: form.requestedRows.filter((_, j) => j !== i) })}>Remove</Button>
              </div>
              {row.startDate && row.endDate && row.endDate < row.startDate && <p className="font-sans text-caption text-danger sm:col-span-8">The end date is before the start date.</p>}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon="plus" onClick={() => set({ requestedRows: [...form.requestedRows, blankRequestedRow()] })}>Add requested position</Button>
          {form.budgetRows.filter(b => b.position.trim()).map((b, i) => (
            <Button key={i} size="sm" variant="ghost" onClick={() => reuseBudgetPosition(b.position.trim())}>Reuse “{b.position.trim()}”</Button>
          ))}
        </div>
      </section>

      <section className="rounded-card border border-line bg-surface p-4">
        <Field label="Justification/s" required>
          <Textarea value={form.justification} onChange={e => set({ justification: e.target.value })} rows={4} placeholder="Why is this position requested?" />
        </Field>
      </section>
    </section>
  );
}

function SignatureSection({ form, signedVersion, locked, gmLocked, setSignature, set, uploadingRole, attachScan }: {
  form: CaptureState;
  signedVersion: number | null;
  locked: (role: SignatureRole, field: keyof SignatureRow) => boolean;
  gmLocked: boolean;
  setSignature: (role: SignatureRole, patch: Partial<SignatureRow>) => void;
  set: (patch: Partial<CaptureState>) => void;
  uploadingRole: SignatureRole | null;
  attachScan: (role: SignatureRole, file: File | null) => Promise<void>;
}) {
  return (
    <section className="rounded-card border border-line bg-surface p-4">
      <h2 className="font-sans text-h3">Signed — paper sign-off record</h2>
      <p className="mb-3 font-sans text-caption text-ink-muted">
        MyOffice records who signed the paper form and when; it does not create signatures. Attach the signed scan (filed in Documents) as evidence.
        {signedVersion !== null && form.version > signedVersion ? ` Signed copy: version ${signedVersion}; current version ${form.version} — reprint and re-sign if the content changed.` : ''}
      </p>
      <div className="flex flex-col gap-3">
        {SIGNATURE_ROLES.map(({ key, label, hint }) => {
          const sig = form.signatures[key];
          const recorded = isRecorded(sig);
          return (
            <div key={key} className="grid gap-2 rounded-card border border-line p-3 lg:grid-cols-[1fr_11rem_1fr_auto]">
              <Field label={`Name (${label})`}><Input value={sig.name} disabled={locked(key, 'name')} onChange={e => setSignature(key, { name: e.target.value })} placeholder={recorded ? '' : 'Blank until signed'} /></Field>
              <Field label="Signed date"><Input type="date" value={sig.signedDate} disabled={locked(key, 'signedDate')} onChange={e => setSignature(key, { signedDate: e.target.value })} /></Field>
              <Field label="Evidence — signed scan">
                <div className="flex items-center gap-2">
                  <Input value={sig.evidenceRef} disabled={locked(key, 'evidenceRef')} onChange={e => setSignature(key, { evidenceRef: e.target.value })} placeholder="Scan file name, or attach →" />
                  <label className="font-sans text-body-sm text-accent">
                    <input type="file" className="sr-only" disabled={locked(key, 'evidenceRef') || uploadingRole === key} onChange={e => { void attachScan(key, e.target.files?.[0] ?? null); e.target.value = ''; }} />
                    {uploadingRole === key ? 'Filing…' : 'Attach'}
                  </label>
                </div>
              </Field>
              <div className="flex items-end pb-1">
                {recorded ? <StatusBadge tone="success">Recorded</StatusBadge> : <StatusBadge>Pending</StatusBadge>}
              </div>
              {hint && (
                <div className="flex flex-wrap items-center gap-2 sm:col-span-4">
                  <span className="font-sans text-caption text-ink-muted">G.M. decision:</span>
                  {(['', 'authorised', 'not_authorised'] as const).map(v => (
                    <Button key={v || 'undecided'} size="sm" variant={form.gmDecision === v ? 'primary' : 'secondary'} disabled={gmLocked && form.gmDecision !== v} onClick={() => set({ gmDecision: v })}>
                      {v === '' ? 'Undecided' : v === 'authorised' ? 'Authorised' : 'Not authorised'}
                    </Button>
                  ))}
                  {gmLocked && <span className="font-sans text-caption text-ink-muted">Recorded decision is preserved.</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-3 font-sans text-caption text-ink-muted">{signatureProgress(form.signatures)} of 4 sign-offs recorded. Blank rows stay blank or pending — nothing is inferred.</p>
    </section>
  );
}
