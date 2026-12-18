// app/leaves/exportLeaves.test.ts — the Leave Records workbook: columns end at Days,
// the title pairs a serif display face with the sans body, and Days stays numeric.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const saveAs = vi.fn();
vi.mock('file-saver', () => ({ saveAs }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { downloadLeavesExcel } from './exportLeaves';
import type { Leave } from './types';

const leaf = (over: Partial<Leave>): Leave => ({
  employee_name: 'Ann Alpha', employee_id: 'C1', department: 'Mining', position: 'Fitter',
  leave_type: 'annual', start_date: '2026-12-17', end_date: '2026-12-21', total_days: 5,
  ...over,
} as Leave);

async function readSaved() {
  const [blob, name] = saveAs.mock.calls.at(-1) as [Blob, string];
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer());
  return { wb, ws: wb.getWorksheet('Leave Records')!, name };
}

describe('downloadLeavesExcel', () => {
  beforeEach(() => saveAs.mockClear());

  it('writes one title row, one header row ending at Days, then the records', async () => {
    await downloadLeavesExcel([leaf({}), leaf({ employee_name: 'Ben Beta', total_days: 3 })], 'All records', 'Leaves');
    const { ws, name } = await readSaved();
    expect(name).toBe('Leaves.xlsx');
    expect(ws.getCell('A1').value).toBe('Leave Records');
    expect(ws.getCell('A1').font?.name).toBe('Georgia');
    expect(ws.getCell('A2').value).toBe('All records');
    const headers = [1, 2, 3, 4, 5, 6, 7, 8].map(i => ws.getRow(4).getCell(i).value);
    expect(headers).toEqual(['Employee', 'Employee ID', 'Department', 'Position', 'Leave type', 'Start date', 'End date', 'Days']);
    expect(ws.getRow(4).getCell(9).value).toBeNull();
    expect(ws.getRow(5).getCell(1).value).toBe('Ann Alpha');
    const days = ws.getRow(6).getCell(8);
    expect(days.value).toBe(3);
    expect(days.type).toBe(2); // ExcelJS ValueType.Number — sums/filters as a number
  });

  it('shows no record columns past Days even when the record carries more fields', async () => {
    await downloadLeavesExcel([leaf({ status: 'approved', reason: 'Rest', handover_to: 'Ben' } as Partial<Leave>)], 'Status: approved', 'Leaves_approved');
    const { ws, name } = await readSaved();
    expect(name).toBe('Leaves_approved.xlsx');
    expect(ws.getCell('A2').value).toBe('Status: approved');
    expect(ws.getRow(4).cellCount).toBe(8);
    expect(ws.getRow(5).cellCount).toBe(8);
  });
});
