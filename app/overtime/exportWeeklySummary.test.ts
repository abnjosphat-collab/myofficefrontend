// app/overtime/exportWeeklySummary.test.ts — the downloaded workbook carries the same inclusive
// Friday-to-Thursday range as the view: title dates from the range, and only the entries inside it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import type { EmployeeLookup } from '@/hooks/useLookups';
import { formatDate } from '@/lib/format';
import { downloadWeeklySummary } from './exportWeeklySummary';
import { weeklyView } from './overtimeLogic';
import type { OTRecord } from './types';

const employees = [{ id: 1, employee_id: 'C1', full_name: 'Jane Doe', designation: 'Fitter' }] as EmployeeLookup[];
const rec = (over: Partial<OTRecord>): OTRecord => ({
  id: 1, employee_name: 'Jane Doe', employee_id: 'C1', position: 'Fitter', overtime_type: 'regular',
  date: '2026-12-04', start_time: '17:00', end_time: '20:00', status: 'pending', planning_status: 'planned', ...over,
});
const records: OTRecord[] = [
  rec({ id: 1, date: '2026-12-03', reason: 'Outside before marker' }),
  rec({ id: 2, date: '2026-12-04', reason: 'Friday job' }),
  rec({ id: 3, date: '2026-12-10', start_time: '08:00', end_time: '11:00', reason: 'Thursday job' }),
  rec({ id: 4, date: '2026-12-11', reason: 'Outside after marker' }),
];

let captured: Blob | null = null;

beforeEach(() => {
  captured = null;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: vi.fn((blob: Blob) => { captured = blob; return 'blob:weekly'; }),
    revokeObjectURL: vi.fn(),
  }));
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('weekly summary workbook range', () => {
  it('titles the workbook with the Fri-Thu range and lists only the entries inside it', async () => {
    const view = weeklyView(records, employees, '2026-12-04', '2026-12-10', 'total');
    await downloadWeeklySummary(view, '2026-12-04', '2026-12-10');
    expect(captured).not.toBeNull();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await captured!.arrayBuffer());
    const ws = wb.getWorksheet('OT Weekly Summary')!;
    expect(ws).toBeTruthy();
    expect(String(ws.getCell(1, 1).value)).toBe(`Overtime Weekly Summary — ${formatDate('2026-12-04')} to ${formatDate('2026-12-10')}`);
    const texts: string[] = [];
    ws.eachRow(row => row.eachCell(cell => { if (typeof cell.value === 'string') texts.push(cell.value); }));
    const joined = texts.join('\n');
    expect(joined).toContain('Friday job');
    expect(joined).toContain('Thursday job');
    expect(joined).not.toContain('Outside before marker');
    expect(joined).not.toContain('Outside after marker');
  });
});
