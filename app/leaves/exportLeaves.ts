// app/leaves/exportLeaves.ts — the Leave Records workbook (owner, 18 Dec 2026): columns end at
// Days (Status/Reason/Contact/Handover/Applied dropped as unnecessary for the report) and the
// sheet is composed like a printed report: serif display title + sans body (the one deliberate
// typeface pairing), quiet subtitle, shared brand header row, zebra rows, numeric right-aligned
// Days, frozen header and print-ready landscape fit. Header styling and the save step come from
// the shared helpers (lib/exportUtils), so the file matches the rest of the ERP's exports.
import { toast } from 'sonner';
import { EXPORT_BRAND_ARGB, saveExcelWorkbook, styleExcelHeaderRow } from '@/lib/exportUtils';
import { fmtDate } from '@/components/shared/utils';
import { typeOf } from './leaveTypes';
import type { Leave } from './types';

const COLUMNS: ReadonlyArray<{ label: string; width: number; value: (l: Leave) => string | number }> = [
  { label: 'Employee', width: 24, value: l => l.employee_name },
  { label: 'Employee ID', width: 14, value: l => l.employee_id },
  { label: 'Department', width: 18, value: l => l.department ?? '' },
  { label: 'Position', width: 20, value: l => l.position ?? '' },
  { label: 'Leave type', width: 16, value: l => typeOf(l.leave_type).name },
  { label: 'Start date', width: 13, value: l => fmtDate(l.start_date) },
  { label: 'End date', width: 13, value: l => fmtDate(l.end_date) },
  { label: 'Days', width: 9, value: l => l.total_days },
];

export async function downloadLeavesExcel(leaves: Leave[], subtitle: string, filename: string): Promise<void> {
  try {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Ozech MyOffice';
    wb.created = new Date();
    const ws = wb.addWorksheet('Leave Records');
    ws.columns = COLUMNS.map(c => ({ width: c.width }));

    const titleRow = ws.addRow(['Leave Records']);
    titleRow.height = 26;
    titleRow.getCell(1).font = { name: 'Georgia', size: 15, bold: true, color: { argb: EXPORT_BRAND_ARGB } };
    ws.mergeCells(1, 1, 1, COLUMNS.length);

    const subRow = ws.addRow([subtitle]);
    subRow.height = 15;
    subRow.getCell(1).font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF6B7B8E' } };
    ws.mergeCells(2, 1, 2, COLUMNS.length);

    ws.addRow([]).height = 6;

    const headerRow = ws.getRow(4);
    headerRow.height = 21;
    COLUMNS.forEach((c, i) => { headerRow.getCell(i + 1).value = c.label; });
    styleExcelHeaderRow(headerRow);
    headerRow.eachCell(cell => {
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = { bottom: { style: 'medium', color: { argb: 'FF86BBD8' } } };
    });

    leaves.forEach((leave, i) => {
      const row = ws.addRow(COLUMNS.map(c => c.value(leave)));
      row.height = 18;
      const bg = i % 2 === 0 ? 'FFFFFFFF' : 'FFEFF6FA';
      row.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1A2F44' } };
        cell.alignment = { vertical: 'middle' };
        cell.border = { bottom: { style: 'hair', color: { argb: 'FFCDDDE8' } } };
      });
      row.getCell(COLUMNS.length).alignment = { horizontal: 'right', vertical: 'middle' };
    });

    ws.views = [{ state: 'frozen', ySplit: 4 }];
    ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: COLUMNS.length } };
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    ws.pageSetup.printTitlesRow = '4:4';

    await saveExcelWorkbook(wb, `${filename}.xlsx`);
    toast.success(`Excel downloaded — ${leaves.length} record${leaves.length !== 1 ? 's' : ''}`);
  } catch (err) {
    toast.error(`Download failed: ${(err as Error).message}`);
  }
}
