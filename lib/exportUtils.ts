// lib/exportUtils.ts — shared constants/helpers for the app's internal-report
// PDF/Excel exports in the sage brand (charcoal-green #233B31). Previously this color and the header
// row styling it drives were redefined ad hoc in ~12 pages. Import from here
// instead so a brand-color change or styling tweak is a one-line edit.
//
// Not for quotations.tsx (a client-facing sales document with its own distinct
// brand identity, intentionally not unified with internal reports) or
// cv-builder.tsx (a demo/vertical app, out of scope for this app's own styling).
import type { Row, Workbook } from 'exceljs';
import type jsPDF from 'jspdf';
import { todayLocal } from './dates';

/** ARGB hex — ExcelJS fill/font colors. */
export const EXPORT_BRAND_ARGB = 'FF233B31';

/** RGB tuple — jsPDF fill/text colors. */
export const EXPORT_BRAND_RGB: [number, number, number] = [35, 59, 49];

/** Pale sage band fill for bespoke internal exports (ARGB and hexstring forms). */
export const EXPORT_BAND_ARGB = 'FFE2EBE4';
export const EXPORT_BAND_HEX = '#E2EBE4';
/** Muted secondary text for printed internal exports (ARGB and hexstring forms). */
export const EXPORT_MUTED_ARGB = 'FF52625A';
export const EXPORT_MUTED_HEX = '#52625A';
/** Sage hairline for printed grids (ARGB form). */
export const EXPORT_LINE_ARGB = 'FFA9BFAE';
/** Primary printed text and brand green (hexstring forms). */
export const EXPORT_INK_HEX = '#1B2923';
export const EXPORT_BRAND_HEX = '#233B31';

/** Bold white text on the brand fill — the standard Excel export header row. */
export function styleExcelHeaderRow(row: Row) {
  row.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXPORT_BRAND_ARGB } };
  });
}

/** "Base_2026-07-26" — no extension; callers append .xlsx/.pdf themselves. */
export function exportFilename(base: string): string {
  return `${base}_${todayLocal()}`;
}

/** Actual h — e.g. SUM(D4:AH4) over all period day columns on that row (ExcelJS: no leading `=`). */
export function excelActualSumFormula(firstDayCol: string, lastDayCol: string, row: number): string {
  return `SUM(${firstDayCol}${row}:${lastDayCol}${row})`;
}

/** Numeric literal for Excel formulas (drops trailing zeros). */
export function excelFormulaHourLiteral(hours: number): string {
  return String(Number(hours.toFixed(2)));
}

/**
 * OT 1.5× Excel formula: Actual minus 208 cap plus each 1.5× OT line as its own +term.
 * HR can append more +hours in the formula bar for manual adjustments.
 */
export function excelOt15Formula(
  actualCol: string,
  row: number,
  moduleOt15Parts: number[],
  regCap = 208,
): string {
  const base = `MAX(0,${actualCol}${row}-${regCap})`;
  if (moduleOt15Parts.length === 0) return `${base}+0`;
  return `${base}+${moduleOt15Parts.map(excelFormulaHourLiteral).join('+')}`;
}

/** The .xlsx MIME type every Excel export saves with. */
export const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Write a workbook and download it as `filename` — the save step every Excel export repeats. */
export async function saveExcelWorkbook(wb: Workbook, filename: string): Promise<void> {
  const { saveAs } = await import('file-saver');
  const buf = await wb.xlsx.writeBuffer();
  saveAs(new Blob([buf], { type: XLSX_MIME_TYPE }), filename);
}

/** Standard autoTable header style for branded internal PDFs (white bold on brand green). */
export const EXPORT_PDF_HEAD_STYLES = {
  fillColor: EXPORT_BRAND_RGB,
  textColor: [255, 255, 255] as [number, number, number],
  fontStyle: 'bold' as const,
  fontSize: 8,
};

/**
 * The branded band at the top of an internal PDF: brand-green strip, white bold title, optional
 * smaller subtitle line. Defaults match the drivers registry export; other exports pass
 * their own band height / text positions and keep identical output.
 */
export function pdfBrandBand(
  doc: jsPDF,
  title: string,
  subtitle?: string,
  opts: { bandHeightMm?: number; titleY?: number; subtitleY?: number } = {},
): void {
  const { bandHeightMm = 22, titleY = 9, subtitleY = 16 } = opts;
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFillColor(...EXPORT_BRAND_RGB);
  doc.rect(0, 0, pageW, bandHeightMm, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14); doc.setFont('helvetica', 'bold');
  doc.text(title, 14, titleY);
  if (subtitle) {
    doc.setFontSize(8); doc.setFont('helvetica', 'normal');
    doc.text(subtitle, 14, subtitleY);
  }
}

/** The "leftText … Page i of N" footer stamped on every page of an internal PDF. */
export function pdfPageFooter(doc: jsPDF, leftText: string): void {
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7); doc.setTextColor(82, 98, 90);
    doc.text(leftText, 14, pageH - 6);
    doc.text(`Page ${i} of ${totalPages}`, pageW - 14, pageH - 6, { align: 'right' });
  }
}

/** 1-based column index → Excel column letter (1 = A, 27 = AA). */
export function excelColumnLetter(col: number): string {
  let n = col;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
