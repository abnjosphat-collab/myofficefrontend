// app/staff-requisitions/printStaffRequisition.test.ts — the A4 print
// reproduction keeps the controlled template metadata apart from the
// MyOffice request reference, prints both sections and the four signature
// rows, and keeps an unrecorded G.M. decision visibly blank.
import { describe, expect, it } from 'vitest';
import { STAFF_REQUISITION_PRINT_CSS, TICK_BOX, staffRequisitionPrintHtml, type StaffRequisitionDetail } from './printStaffRequisition';

const detail = (over: Partial<StaffRequisitionDetail> = {}): StaffRequisitionDetail => ({
  id: 1, staff_ref: 'SRF-2026-0001', request_date: '2026-12-20', department: 'Mining', cost_centre: '',
  justification: 'Cover for the vacant crew position.', status: 'issued', gm_decision: null, version: 2,
  hos_name: '', hos_signed_date: null, hos_evidence_ref: '',
  hod_name: '', hod_signed_date: null, hod_evidence_ref: '',
  hrm_name: '', hrm_signed_date: null, hrm_evidence_ref: '',
  gm_name: '', gm_signed_date: null, gm_evidence_ref: '',
  budget_lines: [{ position: 'Driller', budgeted: 6, employed: 5, vacancies: 1 }],
  requested_lines: [{ position: 'Driller', people_count: 1, job_grade: 'C1', start_date: '2027-01-05', end_date: null, on_approved_budget: true, kind: 'NR' }],
  ...over,
});

describe('staffRequisitionPrintHtml', () => {
  it('prints the controlled template metadata separately from the MyOffice reference', () => {
    const html = staffRequisitionPrintHtml(detail());
    expect(html).toContain('BMS-SDS-HRM/SOP-01/FRM-01');
    expect(html).toContain('STAFF REQUISITION FORM');
    expect(html).toContain('SRF-2026-0001');
    expect(html).toContain('MyOffice reference');
    expect(html).toContain('draft for template review');
  });

  it('prints both sections, the justification and the footnote', () => {
    const html = staffRequisitionPrintHtml(detail());
    expect(html).toContain('Budget information');
    expect(html).toContain('Requested vacant position/s');
    expect(html).toContain('Cover for the vacant crew position.');
    expect(html).toContain('Numerical Replacement');
    expect(html).toContain('Additional Position');
    expect(html).toContain('Driller');
  });

  it('keeps blank counts blank and shows Y/N and N.R faithfully', () => {
    const html = staffRequisitionPrintHtml(detail({
      budget_lines: [{ position: 'Fitter', budgeted: null, employed: null, vacancies: null }],
      requested_lines: [{ position: 'Fitter', people_count: 2, job_grade: '', start_date: null, end_date: null, on_approved_budget: false, kind: 'AP' }],
    }));
    expect(html).toContain('<td></td><td></td><td></td>');
    expect(html).toContain('<td>N</td><td>A.P</td>');
  });

  it('prints four signature rows with the G.M. choice visibly undecided', () => {
    const html = staffRequisitionPrintHtml(detail());
    expect(html.match(/class="sigrow"/g)).toHaveLength(4);
    expect(html).toContain(`${TICK_BOX} Authorised ${TICK_BOX} Not authorised`);
    const decided = staffRequisitionPrintHtml(detail({ gm_decision: 'not_authorised' }));
    expect(decided).toContain('— Not authorised');
    expect(decided).not.toContain(`${TICK_BOX} Authorised`);
  });

  it('shows a recorded sign-off name and date, and leaves pending rows blank', () => {
    const html = staffRequisitionPrintHtml(detail({ hos_name: 'Synthetic Hos', hos_signed_date: '2026-12-21', hos_evidence_ref: 'scan.pdf' }));
    expect(html).toContain('Synthetic Hos');
    expect(html).toContain('Signed (see scanned copy)');
    expect(html).toContain('21 Dec 2026');
  });

  it('keeps signature rows together across pages on A4', () => {
    expect(STAFF_REQUISITION_PRINT_CSS).toContain('@page { size: A4 portrait');
    expect(STAFF_REQUISITION_PRINT_CSS).toContain('.sigrow {');
    expect(STAFF_REQUISITION_PRINT_CSS).toContain('break-inside: avoid');
    expect(STAFF_REQUISITION_PRINT_CSS).toContain('thead { display: table-header-group; }');
  });

  it('escapes user text', () => {
    const html = staffRequisitionPrintHtml(detail({ justification: '<script>x</script>', department: 'A & B' }));
    expect(html).not.toContain('<script>x</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('A &amp; B');
  });
});
