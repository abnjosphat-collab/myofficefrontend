// app/staff-requisitions/staffRequisitionsLogic.ts — pure helpers for the
// Staff Requisitions capture form. The server is the authority for counts,
// dates and the issue gate; these mirror the same rules so the form can say
// what is missing before a save is attempted. Missing stays missing: a blank
// count is null, never zero.

export interface BudgetRow {
  position: string;
  budgeted: string;
  employed: string;
  vacancies: string;
}

export interface RequestedRow {
  position: string;
  people: string;
  jobGrade: string;
  startDate: string;
  endDate: string;
  onApprovedBudget: '' | 'yes' | 'no';
  kind: '' | 'NR' | 'AP';
}

export interface SignatureRow {
  name: string;
  signedDate: string;
  evidenceRef: string;
  evidenceDocumentId: number | null;
}

export type SignatureRole = 'hos' | 'hod' | 'hrm' | 'gm';
export const SIGNATURE_ROLES: { key: SignatureRole; label: string; hint?: string }[] = [
  { key: 'hos', label: 'H.O.S' },
  { key: 'hod', label: 'H.O.D' },
  { key: 'hrm', label: 'H.R.M' },
  { key: 'gm', label: 'G.M', hint: 'Authorised / Not authorised' },
];

export const blankSignature = (): SignatureRow => ({ name: '', signedDate: '', evidenceRef: '', evidenceDocumentId: null });
export const blankBudgetRow = (): BudgetRow => ({ position: '', budgeted: '', employed: '', vacancies: '' });
export const blankRequestedRow = (): RequestedRow => ({ position: '', people: '', jobGrade: '', startDate: '', endDate: '', onApprovedBudget: '', kind: '' });

/** Whole non-negative count from an input; null when blank; NaN when not a whole number. */
export function parseCount(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) return NaN;
  return Number(text);
}

/** Suggested vacancies when both counts are known — a suggestion only, never stored over an entered figure. */
export function suggestedVacancies(budgeted: string, employed: string): number | null {
  const b = parseCount(budgeted);
  const e = parseCount(employed);
  if (b === null || e === null || Number.isNaN(b) || Number.isNaN(e)) return null;
  return b - e;
}

/** True when all three counts are known but vacancies disagrees with budgeted − employed. */
export function vacancyDiscrepancy(row: BudgetRow): boolean {
  const b = parseCount(row.budgeted);
  const e = parseCount(row.employed);
  const v = parseCount(row.vacancies);
  if (b === null || e === null || v === null || Number.isNaN(b) || Number.isNaN(e) || Number.isNaN(v)) return false;
  return v !== b - e;
}

/** A signature row counts as recorded only with name, date and evidence. */
export function isRecorded(sig: SignatureRow): boolean {
  return Boolean(sig.name.trim() && sig.signedDate && (sig.evidenceRef.trim() || sig.evidenceDocumentId));
}

export function signatureProgress(signatures: Record<SignatureRole, SignatureRow>): number {
  return SIGNATURE_ROLES.filter(r => isRecorded(signatures[r.key])).length;
}

export interface StaffFormState {
  requestDate: string;
  department: string;
  costCentre: string;
  justification: string;
  budgetRows: BudgetRow[];
  requestedRows: RequestedRow[];
}

/** The issue gate, mirroring the server: date, department, one complete requested line, justification. */
export function validateForIssue(form: StaffFormState): string[] {
  const errors: string[] = [];
  if (!form.requestDate) errors.push('Give the request date.');
  if (!form.department.trim()) errors.push('Give the department.');
  const complete = form.requestedRows.filter(r => r.position.trim());
  if (complete.length === 0) errors.push('Add at least one requested vacant position.');
  for (const [i, row] of form.requestedRows.entries()) {
    if (!row.position.trim() && !row.people.trim()) continue;
    const people = parseCount(row.people);
    if (!row.position.trim()) errors.push(`Requested line ${i + 1}: give the position.`);
    else if (people === null || Number.isNaN(people) || people < 1) errors.push(`Requested line ${i + 1}: give the number of people requested.`);
    if (row.startDate && row.endDate && row.endDate < row.startDate) errors.push(`Requested line ${i + 1}: the end date is before the start date.`);
  }
  if (!form.justification.trim()) errors.push('Give the justification.');
  return errors;
}
