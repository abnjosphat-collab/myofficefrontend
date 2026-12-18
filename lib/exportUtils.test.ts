// lib/exportUtils.test.ts — the shared export builders every internal XLSX/PDF
// export funnels through: workbook save, PDF brand band, page footer, head styles.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type jsPDF from 'jspdf';
import type { Workbook } from 'exceljs';

const saveAs = vi.fn();
vi.mock('file-saver', () => ({ saveAs }));

import {
  EXPORT_BRAND_RGB,
  EXPORT_PDF_HEAD_STYLES,
  XLSX_MIME_TYPE,
  excelColumnLetter,
  pdfBrandBand,
  pdfPageFooter,
  saveExcelWorkbook,
} from './exportUtils';

function fakeDoc(pages = 1) {
  const calls: unknown[][] = [];
  const record = (name: string) => (...args: unknown[]) => { calls.push([name, ...args]); };
  const doc = {
    internal: { pageSize: { getWidth: () => 297, getHeight: () => 210 } },
    setFillColor: record('setFillColor'),
    rect: record('rect'),
    setTextColor: record('setTextColor'),
    setFontSize: record('setFontSize'),
    setFont: record('setFont'),
    text: record('text'),
    setPage: record('setPage'),
    getNumberOfPages: () => pages,
  };
  return { doc: doc as unknown as jsPDF, calls };
}

describe('saveExcelWorkbook', () => {
  beforeEach(() => saveAs.mockClear());

  it('writes the buffer and saves it as an xlsx blob under the given filename', async () => {
    const writeBuffer = vi.fn().mockResolvedValue(new ArrayBuffer(4));
    const wb = { xlsx: { writeBuffer } } as unknown as Workbook;
    await saveExcelWorkbook(wb, 'Register_2026-12-18.xlsx');
    expect(writeBuffer).toHaveBeenCalledTimes(1);
    expect(saveAs).toHaveBeenCalledTimes(1);
    const [blob, name] = saveAs.mock.calls[0] as [Blob, string];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe(XLSX_MIME_TYPE);
    expect(name).toBe('Register_2026-12-18.xlsx');
  });
});

describe('pdfBrandBand', () => {
  it('draws the brand strip with title and subtitle at the default positions', () => {
    const { doc, calls } = fakeDoc();
    pdfBrandBand(doc, 'Authorised Drivers Registry', 'Generated: …');
    expect(calls).toContainEqual(['setFillColor', ...EXPORT_BRAND_RGB]);
    expect(calls).toContainEqual(['rect', 0, 0, 297, 22, 'F']);
    expect(calls).toContainEqual(['text', 'Authorised Drivers Registry', 14, 9]);
    expect(calls).toContainEqual(['text', 'Generated: …', 14, 16]);
  });

  it('honours a custom band height and text rows, and omits the subtitle when absent', () => {
    const { doc, calls } = fakeDoc();
    pdfBrandBand(doc, 'Title only', undefined, { bandHeightMm: 14, titleY: 8 });
    expect(calls).toContainEqual(['rect', 0, 0, 297, 14, 'F']);
    expect(calls).toContainEqual(['text', 'Title only', 14, 8]);
    expect(calls.filter(c => c[0] === 'text')).toHaveLength(1);
  });
});

describe('pdfPageFooter', () => {
  it('stamps the left text and "Page i of N" on every page', () => {
    const { doc, calls } = fakeDoc(3);
    pdfPageFooter(doc, 'Ozech MyOffice — Confidential');
    expect(calls.filter(c => c[0] === 'setPage').map(c => c[1])).toEqual([1, 2, 3]);
    expect(calls).toContainEqual(['text', 'Ozech MyOffice — Confidential', 14, 204]);
    expect(calls).toContainEqual(['text', 'Page 2 of 3', 283, 204, { align: 'right' }]);
  });
});

describe('shared constants', () => {
  it('head styles are white bold on the brand navy', () => {
    expect(EXPORT_PDF_HEAD_STYLES).toEqual({
      fillColor: EXPORT_BRAND_RGB,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    });
  });

  it('excelColumnLetter maps 1-based indexes', () => {
    expect(excelColumnLetter(1)).toBe('A');
    expect(excelColumnLetter(26)).toBe('Z');
    expect(excelColumnLetter(27)).toBe('AA');
    expect(excelColumnLetter(28)).toBe('AB');
  });
});
