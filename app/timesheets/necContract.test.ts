// NEC contract harness (frontend half) — F-8/F-5 from the architecture review.
//
// Runs the REAL backend routes (via the backend repo's scripts/contract_export.py
// over the shared fixture: synthetic personnel, timesheets, approved leave and
// overtime, standby roster) and feeds the actual JSON responses through the real
// frontend decoding (useTimesheetsData api mappers, with only the HTTP transport
// stubbed), the NEC merge, the totals calculation and the Excel export builder.
// Expected totals are hand-derived below from docs/NEC_TIMESHEET_RULES.md — never
// from the implementation. Workbook formula cells (Actual sum, OT 1.5x) are
// evaluated independently from the sheet's own input cells and compared.
//
// Skips when no backend checkout is resolvable (plain frontend CI without the
// counterpart). The contract workflow (.github/workflows/contract.yml) checks
// the backend out at the pinned revision in scripts/contract/counterpart.json
// and sets NEC_CONTRACT_BE_DIR. Locally it uses the sibling approve-backend.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const FE_ROOT = process.cwd();
const fixturePath = path.join(FE_ROOT, 'scripts/contract/fixture.json');
const beDir = process.env.NEC_CONTRACT_BE_DIR
  ? path.resolve(process.env.NEC_CONTRACT_BE_DIR)
  : [path.resolve(FE_ROOT, '../approve-backend'), path.resolve(FE_ROOT, '../approve-backend-contract'), path.resolve(FE_ROOT, '../../approve-backend')]
      .find(p => existsSync(path.join(p, 'scripts/contract_export.py')));
const python = process.env.NEC_CONTRACT_PYTHON
  ?? (process.platform === 'win32' && beDir && existsSync(path.join(beDir, '.venv/Scripts/python.exe'))
      ? path.join(beDir, '.venv/Scripts/python.exe')
      : 'python3');

type Responses = {
  meta: { backend_revision?: string };
  employees: unknown[]; timesheets: unknown[]; leaves: unknown[]; overtime: unknown[]; standby: unknown[];
};
const hoisted = vi.hoisted(() => ({ responses: null as Responses | null, workbook: null as unknown }));

vi.mock('@/lib/apiClient', () => ({
  ApiError: class ApiError extends Error { status = 500; },
  api: {
    get: async (p: string) => {
      const r = hoisted.responses;
      if (!r) throw new Error('contract responses not generated');
      if (p.startsWith('/api/employees')) return r.employees;
      if (p.startsWith('/api/timesheets')) return r.timesheets;
      if (p.startsWith('/api/leaves')) return r.leaves;
      if (p.startsWith('/api/overtime')) return r.overtime;
      if (p.startsWith('/api/standby')) return r.standby;
      throw new Error(`unexpected contract path ${p}`);
    },
    post: async () => { throw new Error('contract harness is read-only'); },
    patch: async () => { throw new Error('contract harness is read-only'); },
    delete: async () => { throw new Error('contract harness is read-only'); },
  },
}));

vi.mock('@/lib/exportUtils', async importOriginal => {
  const orig = await importOriginal<typeof import('@/lib/exportUtils')>();
  return {
    ...orig,
    saveExcelWorkbook: async (wb: unknown) => { hoisted.workbook = wb; },
  };
});

import { api } from './useTimesheetsData';
import { buildNightExtensionByDate, calcEmployeeTotals } from './calcTotals';
import { mergeEffectiveTimesheets } from './mergeEffectiveTimesheets';
import { makeExporters } from './exportTimesheet';
import { normalizeTimesheetEmployeeCode } from './employeeCode';
import { LEAVE_TYPE_TO_STATUS, fmtDate, getDays, necRosterIds, statusMeta } from './timesheetMeta';
import type { Employee, Period, TimesheetEntry } from './types';

// Hand-derived expectations (period 2026-03-13..2026-04-12; public holidays inside:
// Good Friday 2026-04-03, Easter Saturday 2026-04-04, Easter Sunday 2026-04-05,
// Easter Monday 2026-04-06 — all gazetted in Zimbabwe's 2026 list, GN 1361 of 2025;
// Easter Sunday credit added per owner decision, 2026-12-13). Rules: leave credits 8 normal hours per calendar day in
// its range; approved + pending overtime included, rejected excluded; a worked
// holiday keeps its normal hours and also counts them at 2.0x; an unworked holiday
// credits 8; standby pays a flat 8 once per roster period; night extension pays the
// in-window (18:00-06:00) union of roster night shift plus abutting overtime; the
// 208 regular floor applies with no absence. Derivations:
//  A (Fitter 10h): saved 10 (16 Mar) + leave 4x8 (20-23 Mar) + saved 10 (24 Mar)
//    + worked-holiday 10 (3 Apr, also ot20 10) + PH credits 8+8+8 (4 Apr Easter
//    Saturday, 5 Apr Easter Sunday, 6 Apr Easter Monday) + night 8 (8 Apr)
//    = actual 94 -> reg floor 208. ot15 = 2 (24th) + 2 (25th pending) + 4 (27th
//    overnight) + 2 (8th 20:00-22:00) = 10. Night bonus 8 Apr: roster 22:00-06:00
//    union OT 20:00-22:00 within window = 20:00-06:00 = 10h. Standby 30-31 Mar = 8 once.
//  B (Lamp Room 8h): saved 8 (13 Mar) + leave 4x8 (27-30 Mar) + saved-as-work 8 on
//    Good Friday (mirrored to holiday overtime -> ot20 8) + PH credits 8+8+8 (4, 5, 6 Apr)
//    = actual 72 -> reg floor 208. ot20 = 8 (Good Friday mirror) + 1 (7 Apr holiday OT).
const EXPECTED: Record<string, { actual: number; reg: number; ot15: number; ot20: number; standbyBonus: number; nightAllowanceBonus: number; total: number }> = {
  '101': { actual: 94, reg: 208, ot15: 10, ot20: 10, standbyBonus: 8, nightAllowanceBonus: 10, total: 246 },
  '102': { actual: 72, reg: 208, ot15: 0, ot20: 9, standbyBonus: 0, nightAllowanceBonus: 0, total: 217 },
};

describe.skipIf(!beDir)('NEC contract harness (real backend routes -> FE decode/merge/totals/export)', () => {
  let employees: Employee[];
  let rosterEmployees: Employee[];
  let period: Period;
  let approvedOvertime: Awaited<ReturnType<typeof api.moduleOvertime>>;
  let effective: TimesheetEntry[];
  let getHourTotals: (empId: string) => ReturnType<typeof calcEmployeeTotals>;

  beforeAll(async () => {
    const outPath = path.join(mkdtempSync(path.join(tmpdir(), 'nec-contract-')), 'responses.json');
    execFileSync(python, [path.join(beDir!, 'scripts/contract_export.py'), fixturePath, outPath], { cwd: beDir, timeout: 300_000, stdio: 'pipe' });
    hoisted.responses = JSON.parse(readFileSync(outPath, 'utf8')) as Responses;
    expect(hoisted.responses?.meta.backend_revision).toMatch(/^[0-9a-f]{7,40}$/);

    period = { start: new Date(2026, 2, 13), end: new Date(2026, 3, 12) };
    const periodDateStrs = getDays(period).map(fmtDate);

    employees = await api.employees();
    const rosterIds = necRosterIds(employees);
    rosterEmployees = employees.filter(e => rosterIds.includes(e.id)).sort((a, b) => a.name.localeCompare(b.name));
    expect(rosterEmployees.map(e => e.name)).toEqual(['Rudo Chikafu', 'Tendai Moyo']);

    const [timesheets, approvedLeaves, ot, shiftAssignments] = await Promise.all([
      api.timesheets(fmtDate(period.start), fmtDate(period.end)),
      api.moduleLeaves(period, true),
      api.moduleOvertime(period, true),
      api.shiftAssignments(),
    ]);
    approvedOvertime = ot;
    const employeeIdByHuman = new Map<string, string>();
    employees.forEach(e => { if (e.employeeId) employeeIdByHuman.set(normalizeTimesheetEmployeeCode(e.employeeId), e.id); });

    effective = mergeEffectiveTimesheets({
      timesheets, approvedLeaves, approvedOvertime: ot, shiftAssignments,
      dayStrs: periodDateStrs, rosterIds, employeeIdByHuman,
      leaveTypeToStatus: LEAVE_TYPE_TO_STATUS, statusLabel: s => statusMeta(s).label,
    });
    getHourTotals = (empId: string) => {
      const emp = employees.find(e => e.id === empId);
      return calcEmployeeTotals(empId, effective, {
        periodDates: periodDateStrs, applyRegFloorWithoutAbsent: true,
        nightExtensionByDate: emp ? buildNightExtensionByDate(emp.employeeId, ot, emp.id) : undefined,
      });
    };
  }, 300_000);

  it('decodes real backend payloads and totals match hand-derived values', () => {
    for (const emp of rosterEmployees) {
      const t = getHourTotals(emp.id);
      const exp = EXPECTED[emp.id];
      expect(exp, `expected fixture for ${emp.id}`).toBeDefined();
      expect({ actual: t.actual, reg: t.reg, ot15: t.ot15, ot20: t.ot20, standbyBonus: t.standbyBonus, nightAllowanceBonus: t.nightAllowanceBonus, total: t.total }).toEqual(exp);
    }
  });

  it('evaluates the workbook Actual and OT 1.5x formulas independently from sheet inputs', async () => {
    const exporters = makeExporters({
      employees: rosterEmployees, timesheets: effective, approvedOvertime,
      getHourTotals, period, scope: 'combined', empId: '',
    });
    await exporters.downloadExcel();
    const wb = hoisted.workbook as { getWorksheet: (n: string) => SheetLike };
    expect(wb).toBeTruthy();
    const ws = wb.getWorksheet('Timesheet Summary');
    const days = getDays(period);
    const firstDayCol = 4; // FIXED_COLS (3) + 1
    const actualCol = firstDayCol + days.length;
    const ot15Col = actualCol + 2;
    rosterEmployees.forEach((emp, i) => {
      const row = 3 + i; // HEADER_ROW 2 + 1
      const exp = EXPECTED[emp.id];
      const actualCell = ws.getCell(row, actualCol) as FormulaCell;
      const actualFormula = actualCell.value && typeof actualCell.value === 'object' ? String(actualCell.value.formula ?? '') : '';
      const sumMatch = /^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/.exec(actualFormula);
      expect(sumMatch, `Actual formula shape for ${emp.name}`).toBeTruthy();
      const [, fromCol, , toCol] = sumMatch!;
      const colNum = (letters: string) => letters.split('').reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0);
      let evaluated = 0;
      for (let c = colNum(fromCol); c <= colNum(toCol); c++) {
        const v = ws.getCell(row, c).value;
        if (typeof v === 'number') evaluated += v;
      }
      expect(evaluated, `Actual formula inputs sum for ${emp.name}`).toBeCloseTo(exp.actual, 5);
      expect(actualCell.value && typeof actualCell.value === 'object' ? actualCell.value.result : undefined).toBeCloseTo(exp.actual, 5);

      const ot15Cell = ws.getCell(row, ot15Col) as FormulaCell;
      const formula = ot15Cell.value && typeof ot15Cell.value === 'object' ? String(ot15Cell.value.formula ?? '') : '';
      const literals = [...formula.matchAll(/\+(\d+(?:\.\d+)?)/g)].map(m => Number(m[1]));
      const evaluatedOt15 = Math.max(0, evaluated - 208) + literals.reduce((a, b) => a + b, 0);
      expect(evaluatedOt15, `OT 1.5x formula for ${emp.name}`).toBeCloseTo(exp.ot15, 5);
      // The formula evaluation above is the independent check. When the cell also carries a
      // cached value (literal number, or a formula result), it must agree too.
      const ot15Value = ot15Cell.value;
      if (typeof ot15Value === 'number') {
        expect(ot15Value, `OT 1.5x literal cell for ${emp.name}`).toBeCloseTo(exp.ot15, 5);
      } else if (ot15Value && typeof ot15Value === 'object' && typeof ot15Value.result === 'number') {
        expect(ot15Value.result, `OT 1.5x cached result for ${emp.name}`).toBeCloseTo(exp.ot15, 5);
      }
      expect(getHourTotals(emp.id).ot15).toBeCloseTo(exp.ot15, 5);
    });
  }, 60_000);
});

interface FormulaCell { value?: { formula?: string; result?: number } | number | string }
interface SheetLike { getCell: (row: number, col: number) => FormulaCell & { value?: unknown } }
