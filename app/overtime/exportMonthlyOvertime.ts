// app/overtime/exportMonthlyOvertime.ts — the downloadable monthly overtime slip (Excel workbook and PDF
// one-pager) built from a MonthlyOvertimeSummary. Follows the house export patterns: ExcelJS with the brand
// styling, jsPDF + autoTable for the printable copy.
import type ExcelJS from 'exceljs';
import type { jsPDF } from 'jspdf';
import { formatDate, formatWeekday } from '@/lib/format';
import { EXPORT_BRAND_ARGB, EXPORT_BRAND_RGB } from '@/lib/exportUtils';
import { monthlyOvertimeFilename, type MonthlyOvertimeSummary } from './monthlyOvertime';

const FONT = 'Calibri';
const BORDER = { style: 'thin' as const, color: { argb: 'FF94A3B8' } };
const CELL_BORDER = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };
const HEADERS = ['Date', 'Day', 'Start', 'End', 'Hours', 'Rate', 'Type', 'Planning', 'Status', 'Reason'];
const fmtHours = (n: number): string => (n || 0).toFixed(2);

function statusLine(s: MonthlyOvertimeSummary): string {
  const parts = [
    `${s.totals.count} ${s.totals.count === 1 ? 'entry' : 'entries'}`,
    `${s.totals.pending} pending`,
    `${s.totals.approved} approved`,
    `${s.totals.paid} paid`,
  ];
  if (s.totals.otherStatus > 0) parts.push(`${s.totals.otherStatus} other status`);
  if (s.excludedCount > 0) parts.push(`${s.excludedCount} rejected/cancelled excluded`);
  return parts.join(' · ');
}

/** Build the slip workbook: title, person/period/totals block, one row per entry, totals and signature lines. */
export async function buildMonthlyOvertimeWorkbook(summary: MonthlyOvertimeSummary): Promise<ExcelJS.Workbook> {
  const { default: ExcelJs } = await import('exceljs');
  const wb = new ExcelJs.Workbook();
  wb.creator = 'Ozech MyOffice';
  wb.created = new Date();
  const ws = wb.addWorksheet('Monthly Overtime', { views: [{ state: 'frozen', ySplit: 8 }] });
  const COLS = HEADERS.length;

  ws.mergeCells(1, 1, 1, COLS);
  const title = ws.getCell(1, 1);
  title.value = `Monthly Overtime — ${summary.person.name}${summary.person.employeeId ? ` (${summary.person.employeeId})` : ''}`;
  title.font = { name: FONT, bold: true, size: 14, color: { argb: EXPORT_BRAND_ARGB } };
  title.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 22;

  const info: [string, string][] = [
    ['Employee', summary.person.name],
    ['Mine No.', summary.person.employeeId || '—'],
    ['Period', `${summary.period.label} (${summary.period.cycleLabel})`],
    ['Total hours', `${fmtHours(summary.totals.hours)}h  ·  1.5× ${fmtHours(summary.totals.ot15)}h  ·  2.0× ${fmtHours(summary.totals.ot20)}h${summary.totals.unclassified > 0 ? `  ·  Unclassified ${fmtHours(summary.totals.unclassified)}h` : ''}`],
    ['Entries', statusLine(summary)],
  ];
  info.forEach(([label, value], i) => {
    const row = ws.getRow(2 + i);
    ws.mergeCells(row.number, 1, row.number, 2);
    ws.mergeCells(row.number, 3, row.number, COLS);
    const labelCell = row.getCell(1);
    labelCell.value = label;
    labelCell.font = { name: FONT, bold: true, size: 9 };
    labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF3' } };
    labelCell.border = CELL_BORDER;
    const valueCell = row.getCell(3);
    valueCell.value = value;
    valueCell.font = { name: FONT, size: 9 };
    valueCell.border = CELL_BORDER;
  });

  const hdrRowNum = 8;
  const hdr = ws.getRow(hdrRowNum);
  hdr.values = HEADERS;
  hdr.height = 24;
  hdr.eachCell({ includeEmpty: true }, c => {
    c.font = { name: FONT, bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXPORT_BRAND_ARGB } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = CELL_BORDER;
  });

  summary.entries.forEach((e, i) => {
    const row = ws.getRow(hdrRowNum + 1 + i);
    row.values = [
      formatDate(e.date),
      formatWeekday(new Date(`${e.date}T00:00:00`)),
      e.record.start_time ?? '',
      e.record.end_time ?? '',
      e.hours,
      e.rateLabel,
      e.typeLabel,
      e.planningLabel,
      e.statusLabel,
      e.reason,
    ];
    row.height = 16;
    const stripe = i % 2 === 1;
    row.eachCell({ includeEmpty: true }, c => {
      c.font = { name: FONT, size: 9 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stripe ? 'FFF6F9FB' : 'FFFFFFFF' } };
      c.border = CELL_BORDER;
      c.alignment = { vertical: 'middle', wrapText: true };
    });
    row.getCell(5).numFmt = '0.00';
    row.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
    row.getCell(10).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  });

  const totalsRowNum = hdrRowNum + 1 + summary.entries.length;
  const totalsRow = ws.getRow(totalsRowNum);
  totalsRow.values = ['TOTAL', '', '', '', summary.totals.hours, '', '', '', '', summary.entries.length ? statusLine(summary) : 'No overtime entries in this period.'];
  totalsRow.eachCell({ includeEmpty: true }, c => {
    c.font = { name: FONT, bold: true, size: 9, color: { argb: EXPORT_BRAND_ARGB } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE4EEF5' } };
    c.border = CELL_BORDER;
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  totalsRow.getCell(5).numFmt = '0.00';
  totalsRow.getCell(10).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

  [12, 7, 8, 8, 8, 12, 16, 11, 11, 38].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.autoFilter = { from: { row: hdrRowNum, column: 1 }, to: { row: hdrRowNum, column: COLS } };
  return wb;
}

/** Build the printable one-pager PDF of the slip. */
export async function buildMonthlyOvertimePdf(summary: MonthlyOvertimeSummary): Promise<jsPDF> {
  const { default: JsPdf } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: false });

  doc.setFillColor(...EXPORT_BRAND_RGB);
  doc.rect(0, 0, 210, 14, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('MONTHLY OVERTIME', 105, 9, { align: 'center' });

  doc.setTextColor(...EXPORT_BRAND_RGB);
  doc.setFontSize(10);
  doc.text(`${summary.person.name}${summary.person.employeeId ? `  ·  ${summary.person.employeeId}` : ''}`, 10, 21);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60, 60, 60);
  doc.text(`${summary.period.label}  (${summary.period.cycleLabel})`, 10, 26);
  doc.text(`Total ${fmtHours(summary.totals.hours)}h  ·  1.5× ${fmtHours(summary.totals.ot15)}h  ·  2.0× ${fmtHours(summary.totals.ot20)}h${summary.totals.unclassified > 0 ? `  ·  Unclassified ${fmtHours(summary.totals.unclassified)}h` : ''}`, 10, 31);
  doc.text(statusLine(summary), 10, 36);

  autoTable(doc, {
    startY: 40,
    head: [HEADERS],
    body: summary.entries.map(e => [
      formatDate(e.date),
      formatWeekday(new Date(`${e.date}T00:00:00`)),
      e.record.start_time ?? '',
      e.record.end_time ?? '',
      fmtHours(e.hours),
      e.rateLabel,
      e.typeLabel,
      e.planningLabel,
      e.statusLabel,
      e.reason,
    ]),
    foot: [['TOTAL', '', '', '', fmtHours(summary.totals.hours), '', '', '', '', summary.entries.length ? '' : 'No overtime entries in this period.']],
    styles: { fontSize: 8, cellPadding: 1.2, lineColor: [148, 163, 184], lineWidth: 0.1 },
    headStyles: { fillColor: EXPORT_BRAND_RGB, textColor: 255, fontStyle: 'bold', halign: 'center' },
    footStyles: { fillColor: [228, 238, 245], textColor: EXPORT_BRAND_RGB, fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: [246, 249, 251] },
    columnStyles: { 4: { halign: 'right' }, 9: { cellWidth: 42, halign: 'left' } },
  });

  let y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40) + 10;
  doc.setFontSize(9);
  doc.setTextColor(...EXPORT_BRAND_RGB);
  doc.text('Employee signature:', 10, y);
  doc.text('Supervisor / Foreman:', 110, y);
  doc.setDrawColor(148, 163, 184);
  doc.line(10, y + 6, 95, y + 6);
  doc.line(110, y + 6, 195, y + 6);
  y += 14;
  doc.setFontSize(7);
  doc.setTextColor(120, 130, 140);
  doc.text('Generated from MyOffice Overtime. Rejected and cancelled requests are excluded and counted above.', 10, y);
  return doc;
}

/** Download the slip as an Excel workbook. */
export async function downloadMonthlyOvertimeExcel(summary: MonthlyOvertimeSummary): Promise<void> {
  const { saveAs } = await import('file-saver');
  const wb = await buildMonthlyOvertimeWorkbook(summary);
  const buf = await wb.xlsx.writeBuffer();
  saveAs(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    monthlyOvertimeFilename(summary, 'xlsx'),
  );
}

/** Download the slip as a printable PDF. */
export async function downloadMonthlyOvertimePdf(summary: MonthlyOvertimeSummary): Promise<void> {
  const doc = await buildMonthlyOvertimePdf(summary);
  doc.save(monthlyOvertimeFilename(summary, 'pdf'));
}
