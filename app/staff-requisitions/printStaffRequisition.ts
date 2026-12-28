// app/staff-requisitions/printStaffRequisition.ts — the A4 print reproduction
// of the controlled Staff Requisition Form (template BMS-SDS-HRM/SOP-01/FRM-01,
// Revision 01, first issued 01/02/2023, as photographed). The template
// metadata is the controlled document's; the MyOffice reference (SRF-…) is
// the individual request's and is printed on its own line. Until the approved
// blank template itself is reused for printing, the reproduction is marked
// as a MyOffice draft for template review. Signature rows never split.
import { formatDate } from '@/lib/format';
import { printHtml } from '@/app/documents/viewer/printing';
import { isRecorded, SIGNATURE_ROLES, type SignatureRole } from './staffRequisitionsLogic';

export interface StaffRequisitionDetail {
  id: number;
  staff_ref: string;
  request_date: string;
  department: string;
  cost_centre: string;
  justification: string;
  status: string;
  gm_decision: string | null;
  version: number;
  hos_name: string; hos_signed_date: string | null; hos_evidence_ref: string;
  hod_name: string; hod_signed_date: string | null; hod_evidence_ref: string;
  hrm_name: string; hrm_signed_date: string | null; hrm_evidence_ref: string;
  gm_name: string; gm_signed_date: string | null; gm_evidence_ref: string;
  budget_lines: { position: string; budgeted: number | null; employed: number | null; vacancies: number | null }[];
  requested_lines: {
    position: string; people_count: number | null; job_grade: string;
    start_date: string | null; end_date: string | null;
    on_approved_budget: boolean | null; kind: string;
  }[];
}

/** The paper tick box printed beside the G.M. choices (a text glyph in the printed document, not a UI icon). */
export const TICK_BOX = String.fromCodePoint(0x2610);

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const count = (n: number | null) => (n === null || n === undefined ? '' : String(n));
const dateOrBlank = (d: string | null) => (d ? formatDate(d) : '');

export const STAFF_REQUISITION_PRINT_CSS = `
@page { size: A4 portrait; margin: 12mm; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 0.4mm solid black; padding: 1.2mm 2mm; font-size: 10.5pt; }
th { background: gainsboro; text-align: left; }
.meta td { font-size: 9.5pt; padding: 0.8mm 1.5mm; }
.meta .docno { font-size: 8.5pt; }
h1.title { text-align: center; font-size: 16pt; margin: 3mm 0 2mm; }
.headline { font-size: 11.5pt; margin: 1mm 0; }
.sect { font-weight: 700; font-size: 12pt; margin: 3.5mm 0 1.5mm; }
.foot-note { font-size: 9.5pt; margin: 1.5mm 0 0; }
.just { border-bottom: 0.4mm solid black; min-height: 8mm; padding: 1.5mm 2mm; font-size: 11pt; white-space: pre-wrap; }
.sigrow { display: flex; gap: 6mm; align-items: flex-end; margin-top: 3mm; break-inside: avoid; }
.sigrow .lab { font-size: 10pt; font-weight: 700; text-align: center; }
.sigrow .line { border-bottom: 0.4mm solid black; min-height: 6mm; }
.disclaimer { color: darkred; font-weight: 700; font-size: 10pt; margin-top: 3mm; }
.repro { font-size: 8.5pt; color: dimgray; margin-top: 1.5mm; }
thead { display: table-header-group; }
`;

export function staffRequisitionPrintHtml(r: StaffRequisitionDetail): string {
  const budgetRows = (r.budget_lines ?? []).map((l, i) => `<tr><td>${i + 1}.</td><td>${esc(l.position)}</td><td>${count(l.budgeted)}</td><td>${count(l.employed)}</td><td>${count(l.vacancies)}</td></tr>`).join('');
  const requestedRows = (r.requested_lines ?? []).map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.position)}</td><td>${count(l.people_count)}</td><td>${esc(l.job_grade)}</td><td>${esc(dateOrBlank(l.start_date))}</td><td>${esc(dateOrBlank(l.end_date))}</td><td>${l.on_approved_budget === null ? '' : l.on_approved_budget ? 'Y' : 'N'}</td><td>${esc(l.kind === 'NR' ? 'N.R' : l.kind === 'AP' ? 'A.P' : '')}</td></tr>`).join('');
  const sigRows = SIGNATURE_ROLES.map(({ key, label, hint }: { key: SignatureRole; label: string; hint?: string }) => {
    const name = r[`${key}_name` as keyof StaffRequisitionDetail] as string;
    const signedDate = r[`${key}_signed_date` as keyof StaffRequisitionDetail] as string | null;
    const evidence = r[`${key}_evidence_ref` as keyof StaffRequisitionDetail] as string;
    const recorded = isRecorded({ name: String(name ?? ''), signedDate: signedDate ?? '', evidenceRef: String(evidence ?? ''), evidenceDocumentId: null });
    const gmChoice = key === 'gm'
      ? (r.gm_decision ? ` — ${r.gm_decision === 'authorised' ? 'Authorised' : 'Not authorised'}` : ` ${TICK_BOX} Authorised ${TICK_BOX} Not authorised`)
      : '';
    return `<div class="sigrow">
      <div style="flex:2"><div class="line">${recorded ? esc(name) : ''}</div><div class="lab">Name: ${label}${hint ? ` (${hint})` : ''}${esc(gmChoice)}</div></div>
      <div style="flex:2"><div class="line">${recorded ? 'Signed (see scanned copy)' : ''}</div><div class="lab">Sign:</div></div>
      <div style="flex:1"><div class="line">${recorded ? esc(dateOrBlank(signedDate)) : ''}</div><div class="lab">Date</div></div>
    </div>`;
  }).join('');
  return `
  <table class="meta">
    <tr><td style="width:26%"><b>DALLAGLIO</b></td><td style="width:44%;text-align:center"><b>PICKSTONE PEERLESS MINE</b></td><td style="width:15%">Document Status</td><td>Final</td></tr>
    <tr><td rowspan="3"></td><td>Document Type: FORM</td><td>First Issue Date</td><td>01/02/2023</td></tr>
    <tr><td>Document Title: STAFF REQUISITION FORM</td><td>Revision Date</td><td>N/A</td></tr>
    <tr><td class="docno">Document No.: BMS-SDS-HRM/SOP-01/FRM-01</td><td>Revision No.</td><td>01</td></tr>
  </table>
  <h1 class="title">STAFF REQUISITION FORM</h1>
  <p class="headline">Date: <b>${esc(dateOrBlank(r.request_date))}</b> &nbsp;&nbsp; Dept: <b>${esc(r.department)}</b> &nbsp;&nbsp; Cost Centre: <b>${esc(r.cost_centre)}</b></p>
  <p class="headline">MyOffice reference: <b>${esc(r.staff_ref)}</b> &nbsp;·&nbsp; Version ${esc(r.version)} &nbsp;·&nbsp; ${esc(r.status === 'issued' ? 'Issued' : 'Draft')}</p>
  <p class="sect">Budget information <span style="font-weight:400;font-size:10pt">(Please indicate budget status for the required positions)</span></p>
  <table><thead><tr><th style="width:8%">No.</th><th>Position</th><th>Number of Budgeted people per job title</th><th>Number of people employed</th><th>Current Vacancies</th></tr></thead><tbody>${budgetRows || '<tr><td colspan="5"></td></tr>'}</tbody></table>
  <p class="sect">Requested vacant position/s</p>
  <table><thead><tr><th style="width:8%">No.</th><th>Position</th><th>No of People</th><th>Job Grade</th><th>Start Date</th><th>End Date</th><th>On approved budget (Y/N)</th><th>N.R /A.P</th></tr></thead><tbody>${requestedRows || '<tr><td colspan="8"></td></tr>'}</tbody></table>
  <p class="foot-note">*** <b>N.R</b> - (Numerical Replacement), <b>A.P</b> – (Additional Position)</p>
  <p class="sect">Justification/s:</p>
  <div class="just">${esc(r.justification)}</div>
  <p class="sect">Signed:</p>
  ${sigRows}
  <p class="disclaimer">Disclaimer: Always refer to the Dallaglio Zebsoft electronic system to confirm that this print is the latest version before use.</p>
  <p class="repro">MyOffice reproduction — draft for template review (controlled template BMS-SDS-HRM/SOP-01/FRM-01 Rev 01). MyOffice reference ${esc(r.staff_ref)} is the individual request, separate from the template document number.</p>`;
}

export function printStaffRequisition(r: StaffRequisitionDetail): void {
  void printHtml(staffRequisitionPrintHtml(r), `Staff requisition ${r.staff_ref}`, STAFF_REQUISITION_PRINT_CSS);
}
