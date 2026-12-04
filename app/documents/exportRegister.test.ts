// app/documents/exportRegister.test.ts — the register export: verbatim codes, bounded
// paging, failed ranges kept visible, cancel respected.
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  REGISTER_COLUMNS, REGISTER_MAX_PAGES, REGISTER_PAGE_SIZE,
  buildRegisterBuffer, collectRegisterRows, failedRangeText, registerRow,
} from './exportRegister';
import type { DocumentFile } from './types';

const doc = (patch: Partial<DocumentFile> = {}): DocumentFile => ({
  id: 'd1', name: 'Pump Report.xlsx', originalName: 'pump report (2).xlsx',
  type: 'spreadsheet', ext: 'xlsx', folderId: 'f1', folderPath: 'Plant > Pumps',
  size: 2048, starred: true, description: 'Q3 readings', tags: ['pumps', 'Q3'],
  uploadedBy: 'A. Nkosi', createdAt: '2026-11-02T08:00:00Z', updatedAt: '2026-11-03T09:00:00Z',
  url: 'https://files.test/d1', deletedAt: null, deletedBy: '', foundInside: false,
  printCopyUrl: '', printCopyName: '', printCopySize: 0, ...patch,
});

describe('registerRow', () => {
  it('writes codes and dates verbatim, never prettified', () => {
    const row = registerRow(doc({ type: 'spreadsheet', ext: 'xlsx' }));
    expect(row.type).toBe('spreadsheet');
    expect(row.ext).toBe('xlsx');
    expect(row.added).toBe('2026-11-02T08:00:00Z');
    expect(row.changed).toBe('2026-11-03T09:00:00Z');
    expect(row.size).toBe(2048);
    expect(row.starred).toBe('Yes');
    expect(row.tags).toBe('pumps; Q3');
  });

  it('exposes no file bytes, links or inside-file text', () => {
    expect(Object.keys(registerRow(doc())).sort()).toEqual(REGISTER_COLUMNS.map(c => c.key).sort());
    const values = Object.values(registerRow(doc({ url: 'https://files.test/d1' })));
    expect(values).not.toContain('https://files.test/d1');
  });
});

describe('collectRegisterRows', () => {
  const controller = () => new AbortController();

  it('pages until the total is covered', async () => {
    const seen: number[] = [];
    const out = await collectRegisterRows(async (offset, limit) => {
      seen.push(offset);
      expect(limit).toBe(REGISTER_PAGE_SIZE);
      const remaining = 1200 - offset;
      return { items: Array.from({ length: Math.min(remaining, limit) }, (_, i) => doc({ id: `d${offset + i}` })), total: 1200 };
    }, { signal: controller().signal });
    expect(seen).toEqual([0, 500, 1000]);
    expect(out.rows).toHaveLength(1200);
    expect(out.failedRanges).toEqual([]);
    expect(out.capped).toBe(false);
    expect(out.cancelled).toBe(false);
  });

  it('keeps fetched rows and names the failed span when a page fails', async () => {
    const progress: [number, number][] = [];
    const out = await collectRegisterRows(async (offset) => {
      if (offset === 500) throw new Error('the server said 500');
      return { items: [doc({ id: `d${offset}` })], total: 1200 };
    }, { signal: controller().signal, onProgress: (done, total) => { progress.push([done, total]); } });
    expect(out.rows.map(r => r.id)).toEqual(['d0', 'd1000']);
    expect(out.failedRanges).toEqual([{ from: 501, to: 1000 }]);
    expect(failedRangeText(out.failedRanges[0])).toBe('rows 501–1000');
    expect(progress[0]).toEqual([1, 1200]);
  });

  it('stops at the page guard and says it is capped', async () => {
    const out = await collectRegisterRows(async (offset) => ({
      items: Array.from({ length: REGISTER_PAGE_SIZE }, (_, i) => doc({ id: `d${offset + i}` })),
      total: REGISTER_PAGE_SIZE * REGISTER_MAX_PAGES + 1,
    }), { signal: controller().signal });
    expect(out.rows).toHaveLength(REGISTER_PAGE_SIZE * REGISTER_MAX_PAGES);
    expect(out.capped).toBe(true);
  });

  it('stops on cancel without marking pages failed', async () => {
    const abort = controller();
    const out = await collectRegisterRows(async () => {
      abort.abort();
      return { items: [doc()], total: 1200 };
    }, { signal: abort.signal });
    expect(out.cancelled).toBe(true);
    expect(out.failedRanges).toEqual([]);
  });
});

describe('buildRegisterBuffer', () => {
  it('writes one styled sheet with the verbatim register', async () => {
    const { buffer, filename } = await buildRegisterBuffer([doc(), doc({ id: 'd2', name: 'Notes.txt', starred: false })]);
    expect(filename).toMatch(/^Documents_Register_\d{4}-\d{2}-\d{2}\.xlsx$/);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer);
    const ws = book.getWorksheet('Register')!;
    expect(ws.getRow(1).values).toEqual(expect.arrayContaining(['Name', 'Type', 'Extension', 'Size (bytes)', 'Comment']));
    expect(ws.rowCount).toBe(3);
    const header = ws.getRow(1);
    expect(header.getCell(1).font?.bold).toBe(true);
    // Column keys do not survive a write/read round-trip: address cells by position.
    const at = (key: string) => REGISTER_COLUMNS.findIndex(c => c.key === key) + 1;
    expect(ws.getRow(2).getCell(at('name')).value).toBe('Pump Report.xlsx');
    expect(ws.getRow(2).getCell(at('size')).value).toBe(2048);
    expect(ws.getRow(3).getCell(at('starred')).value).toBe('');
    expect(ws.views).toMatchObject([{ state: 'frozen', ySplit: 1 }]);
  });

  it('builds an empty register without failing', async () => {
    const { buffer } = await buildRegisterBuffer([]);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer);
    expect(book.getWorksheet('Register')!.rowCount).toBe(1);
  });
});
