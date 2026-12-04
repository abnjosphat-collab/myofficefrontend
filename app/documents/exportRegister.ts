// app/documents/exportRegister.ts — the whole-library register export: every file the
// current search finds (all pages, not just the loaded one) as ONE styled XLSX.
//
// The register is metadata only: names, codes, folders, sizes, tags, comments, dates.
// Codes (type, extension) and dates are written verbatim — never prettified or
// re-cased — so the sheet matches the server exactly. File bytes, stored links and
// the words inside files are never columns here.
'use client';

import { styleExcelHeaderRow, exportFilename } from '@/lib/exportUtils';
import type { DocumentFile } from './types';

/** One server page per request; the backend caps a page at 500 rows. */
export const REGISTER_PAGE_SIZE = 500;
/** A runaway guard: 40 pages of 500 rows. Past it the export stops and says so. */
export const REGISTER_MAX_PAGES = 40;

export interface RegisterColumn { key: string; label: string; width: number }

export const REGISTER_COLUMNS: RegisterColumn[] = [
  { key: 'name', label: 'Name', width: 36 },
  { key: 'type', label: 'Type', width: 16 },
  { key: 'ext', label: 'Extension', width: 10 },
  { key: 'folder', label: 'Folder', width: 34 },
  { key: 'size', label: 'Size (bytes)', width: 14 },
  { key: 'starred', label: 'Starred', width: 9 },
  { key: 'tags', label: 'Tags', width: 30 },
  { key: 'comment', label: 'Comment', width: 40 },
  { key: 'addedBy', label: 'Added by', width: 20 },
  { key: 'added', label: 'Added', width: 22 },
  { key: 'changed', label: 'Changed', width: 22 },
  { key: 'original', label: 'Original file name', width: 32 },
];

export type RegisterRow = Record<string, string | number>;

/** One file as one sheet row. Codes and dates verbatim; no bytes, links or file text. */
export function registerRow(doc: DocumentFile): RegisterRow {
  return {
    name: doc.name,
    type: doc.type,
    ext: doc.ext,
    folder: doc.folderPath,
    size: doc.size,
    starred: doc.starred ? 'Yes' : '',
    tags: doc.tags.join('; '),
    comment: doc.description,
    addedBy: doc.uploadedBy,
    added: doc.createdAt,
    changed: doc.updatedAt,
    original: doc.originalName,
  };
}

export interface RegisterPage {
  items: DocumentFile[];
  total: number;
}

/** A 1-based row span (`from 501 to 1000`) whose page request failed. */
export interface FailedRange {
  from: number;
  to: number;
}

export interface CollectResult {
  rows: DocumentFile[];
  total: number;
  failedRanges: FailedRange[];
  /** The total ran past the page guard: only the first rows are here. */
  capped: boolean;
  /** The person cancelled: the rows are incomplete and must not be downloaded. */
  cancelled: boolean;
}

/**
 * Walk the whole search result page by page (limit/offset) until `total` is
 * covered or the page guard stops it. A failed page is recorded as its row span
 * and skipped — the rows already fetched are kept, never silently dropped. A
 * cancelled run stops at once and reports `cancelled` so the caller downloads
 * nothing.
 */
export async function collectRegisterRows(
  fetchPage: (offset: number, limit: number, signal: AbortSignal) => Promise<RegisterPage>,
  opts: { signal: AbortSignal; onProgress?: (done: number, total: number) => void },
): Promise<CollectResult> {
  const { signal, onProgress } = opts;
  const rows: DocumentFile[] = [];
  const failedRanges: FailedRange[] = [];
  let total = 0;
  let pages = 0;
  let cancelled = false;

  for (;;) {
    if (signal.aborted) { cancelled = true; break; }
    if (pages >= REGISTER_MAX_PAGES) break;
    const offset = pages * REGISTER_PAGE_SIZE;
    if (pages > 0 && offset >= total) break;
    let page: RegisterPage;
    try {
      page = await fetchPage(offset, REGISTER_PAGE_SIZE, signal);
    } catch {
      if (signal.aborted) { cancelled = true; break; }
      const end = total > 0 ? Math.min(offset + REGISTER_PAGE_SIZE, total) : offset + REGISTER_PAGE_SIZE;
      failedRanges.push({ from: offset + 1, to: end });
      pages += 1;
      continue;
    }
    if (pages === 0) total = page.total;
    rows.push(...page.items);
    pages += 1;
    onProgress?.(rows.length, total);
    if (rows.length >= total || page.items.length === 0) break;
  }

  return { rows, total, failedRanges, capped: total > pages * REGISTER_PAGE_SIZE, cancelled };
}

/** The row-span text for a failure toast: "rows 501–1000". */
export const failedRangeText = (r: FailedRange): string => `rows ${r.from}–${r.to}`;

/**
 * ONE styled workbook for the register: the shared brand-navy header row, frozen
 * header, and the export filename base (the caller appends nothing). Returns the
 * file bytes and the name to save them under.
 */
export async function buildRegisterBuffer(docs: readonly DocumentFile[]): Promise<{ buffer: ArrayBuffer; filename: string }> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ozech MyOffice';
  wb.created = new Date();
  const ws = wb.addWorksheet('Register', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = REGISTER_COLUMNS.map(c => ({ header: c.label, key: c.key, width: c.width }));
  styleExcelHeaderRow(ws.getRow(1));
  docs.forEach(d => { ws.addRow(registerRow(d)); });
  ws.getColumn('size').numFmt = '0';
  const raw = await wb.xlsx.writeBuffer();
  const buffer = raw instanceof ArrayBuffer ? raw : new Uint8Array(raw).buffer as ArrayBuffer;
  return { buffer, filename: `${exportFilename('Documents_Register')}.xlsx` };
}
