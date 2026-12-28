// app/staff-requisitions/staffRequisitionsLogic.test.ts — vacancy suggestion
// never invents a figure, missing stays distinct from zero, and the issue
// gate mirrors the server rules.
import { describe, expect, it } from 'vitest';
import {
  blankBudgetRow, isRecorded, parseCount, signatureProgress,
  suggestedVacancies, vacancyDiscrepancy, validateForIssue, type StaffFormState,
} from './staffRequisitionsLogic';

describe('counts', () => {
  it('keeps a blank count missing, distinct from zero', () => {
    expect(parseCount('')).toBeNull();
    expect(parseCount('0')).toBe(0);
    expect(parseCount(' 4 ')).toBe(4);
    expect(Number.isNaN(parseCount('1.5'))).toBe(true);
    expect(Number.isNaN(parseCount('-2'))).toBe(true);
  });
  it('suggests vacancies only when both counts are known', () => {
    expect(suggestedVacancies('6', '5')).toBe(1);
    expect(suggestedVacancies('6', '')).toBeNull();
    expect(suggestedVacancies('', '5')).toBeNull();
  });
  it('flags a recorded vacancy figure that disagrees', () => {
    expect(vacancyDiscrepancy({ ...blankBudgetRow(), budgeted: '6', employed: '5', vacancies: '1' })).toBe(false);
    expect(vacancyDiscrepancy({ ...blankBudgetRow(), budgeted: '6', employed: '5', vacancies: '3' })).toBe(true);
    expect(vacancyDiscrepancy({ ...blankBudgetRow(), budgeted: '6', employed: '5' })).toBe(false);
  });
});

describe('signatures', () => {
  it('counts a sign-off only with name, date and evidence', () => {
    const done = { name: 'A. Person', signedDate: '2026-12-21', evidenceRef: 'scan.pdf', evidenceDocumentId: null };
    expect(isRecorded(done)).toBe(true);
    expect(isRecorded({ ...done, evidenceRef: '', evidenceDocumentId: null })).toBe(false);
    expect(isRecorded({ ...done, signedDate: '' })).toBe(false);
    const blank = { name: '', signedDate: '', evidenceRef: '', evidenceDocumentId: null };
    expect(signatureProgress({ hos: done, hod: blank, hrm: blank, gm: blank })).toBe(1);
  });
});

describe('validateForIssue', () => {
  const base: StaffFormState = {
    requestDate: '2026-12-20', department: 'Electrical', costCentre: '', justification: 'Replace the leaver.',
    budgetRows: [], requestedRows: [],
  };
  it('requires date, department, justification and one complete requested line', () => {
    expect(validateForIssue(base)).toContain('Add at least one requested vacant position.');
    expect(validateForIssue({ ...base, requestDate: '' })).toContain('Give the request date.');
    expect(validateForIssue({ ...base, justification: '  ' })).toContain('Give the justification.');
  });
  it('allows an unbudgeted additional position with no cost centre or job grade', () => {
    const form: StaffFormState = {
      ...base,
      requestedRows: [{ position: 'Crane Operator', people: '1', jobGrade: '', startDate: '2027-01-05', endDate: '', onApprovedBudget: 'no', kind: 'AP' }],
    };
    expect(validateForIssue(form)).toEqual([]);
  });
  it('catches end before start', () => {
    const form: StaffFormState = {
      ...base,
      requestedRows: [{ position: 'Fitter', people: '1', jobGrade: '', startDate: '2027-02-01', endDate: '2027-01-01', onApprovedBudget: '', kind: '' }],
    };
    expect(validateForIssue(form).some(e => e.includes('end date is before'))).toBe(true);
  });
});
