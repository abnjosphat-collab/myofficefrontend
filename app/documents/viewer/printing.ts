// app/documents/viewer/printing.ts — print from inside the page, with no download first. Everything prints through a
// full-size (but invisible) frame, so the browser actually lays the content out before printing — a 0×0 hidden frame
// printed blank or clipped pages in real browsers. The frame is removed once the print dialog has been dealt with,
// so nothing is left on screen afterwards.
import { formatDate } from '@/lib/format';
import type { PrintRoute } from '../documentLogic';
import { fetchContent } from './contentUrl';
import { requestRendition } from './rendition';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function printFrame(): HTMLIFrameElement {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.title = 'Print';
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none';
  document.body.appendChild(frame);
  return frame;
}

/** Remove the frame once the print dialog has been dealt with (or, if the browser never says so, after a minute). */
function cleanUpLater(frame: HTMLIFrameElement, extra?: () => void): void {
  let done = false;
  const finish = () => { if (!done) { done = true; frame.remove(); extra?.(); } };
  frame.contentWindow?.addEventListener('afterprint', () => setTimeout(finish, 500), { once: true });
  setTimeout(finish, 60_000);
}

const printedOn = (): string => formatDate(new Date());

/** Print a piece of HTML (a drawn Word file, a table, plain text, an image). Waits for fonts and images first. */
export async function printHtml(html: string, title: string, css = ''): Promise<void> {
  const frame = printFrame();
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) { frame.remove(); throw new Error('This browser would not open the print dialog.'); }
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
    `<style>@page{margin:12mm}body{margin:0;font-family:system-ui,sans-serif;color:black}` +
    `.print-foot{margin-top:6mm;font:10px system-ui,sans-serif;color:gray}` + css + `</style></head><body>${html}` +
    `<p class="print-foot">${escapeHtml(title)} — printed ${printedOn()}</p></body></html>`,
  );
  doc.close();
  await Promise.all(Array.from(doc.images).map(img => (img.complete ? null : new Promise(resolve => { img.onload = img.onerror = () => resolve(null); }))));
  try { await doc.fonts.ready; } catch { /* fonts are a nicety, never a reason to fail the print */ }
  // One beat for the frame to lay out before the dialog opens.
  await new Promise(resolve => setTimeout(resolve, 80));
  frame.contentWindow.focus();
  frame.contentWindow.print();
  cleanUpLater(frame);
}

/** An image, fitted to the page. */
export const printImage = (url: string, title: string) =>
  printHtml(`<img src="${escapeHtml(url)}" alt="" style="max-width:100%;display:block;margin:0 auto">`, title, '@page{margin:12mm}');

/** A PDF held in memory: shown at full size in the print frame and printed once its viewer has had a beat to render. */
export function printPdf(blob: Blob): Promise<void> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const frame = printFrame();
    frame.onload = () => {
      // onload fires when the PDF embed starts, not when its pages are drawn; printing in that instant
      // produced blank first pages. A short beat in a full-size frame lets the viewer render first.
      setTimeout(() => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
          resolve();
        } catch (e) {
          reject(e instanceof Error ? e : new Error('This browser would not open the print dialog.'));
        }
      }, 350);
    };
    frame.src = objectUrl;
    cleanUpLater(frame, () => URL.revokeObjectURL(objectUrl));
  });
}

/**
 * Fetch a PDF from a URL (a server rendition) and print it, page for page as laid out.
 */
export async function printPdfUrl(url: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`the server said ${res.status}`);
  await printPdf(await res.blob());
}

/** One drawn Word section's authored size in CSS pixels (what docx-preview laid it out at, 96 px per inch). */
export interface DocxSectionSize { width: number; height: number }

/**
 * Named-page print CSS for a drawn Word file, from the sections' authored sizes. Each distinct size gets a
 * named `@page` with that exact size and no margin (the section carries its own margins as padding), so
 * portrait and landscape sections print on their own paper instead of every page defaulting to the printer's
 * Letter portrait and clipping the wide sections. `pageNames[i]` is the class to put on section i (the caller
 * clones the drawing, so classes here never touch the preview). Nothing is reflowed or shrunk to fit.
 */
export function docxPrintCss(sections: readonly DocxSectionSize[]): { css: string; pageNames: string[] } {
  const mm = (px: number): number => Math.round(((px * 25.4) / 96) * 10) / 10;
  const byKey = new Map<string, string>();
  const pageNames: string[] = [];
  const rules: string[] = [];
  for (const s of sections) {
    const w = mm(s.width);
    const h = mm(s.height);
    const key = `${w}x${h}`;
    let name = byKey.get(key);
    if (!name) {
      name = `docxpg${byKey.size}`;
      byKey.set(key, name);
      rules.push(`@page ${name}{size:${w}mm ${h}mm;margin:0}`);
    }
    pageNames.push(name);
  }
  const first = sections[0] ? `@page{size:${mm(sections[0].width)}mm ${mm(sections[0].height)}mm;margin:0}` : '';
  const classRules = [...byKey.values()].map(n => `.${n}{page:${n}}`);
  return { css: [first, ...rules, ...classRules].join(''), pageNames };
}

/** Plain text, keeping its line breaks. */
export const printText = (text: string, title: string) =>
  printHtml(`<pre>${escapeHtml(text)}</pre>`, title, 'pre{white-space:pre-wrap;word-break:break-word;font:12px/1.5 ui-monospace,monospace}');

/** A table of rows of cells (a spreadsheet sheet), with an honest note about what the drawing leaves out. */
export function printTable(rows: readonly (readonly string[])[], title: string, note?: string): Promise<void> {
  const body = rows.map(r => `<tr>${r.map(c => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('');
  const noteHtml = note ? `<p style="margin:4mm 8mm 0;font:11px system-ui,sans-serif;color:dimgray">${escapeHtml(note)}</p>` : '';
  return printHtml(`<h1>${escapeHtml(title)}</h1>${noteHtml}<table>${body}</table>`, title, 'h1{font-size:14px;margin:8mm 8mm 3mm}table{border-collapse:collapse;margin:4mm 8mm 0;font-size:11px}td{border:1px solid gray;padding:2px 5px;vertical-align:top}@page{size:landscape;margin:8mm}');
}

/**
 * Fetch a stored PDF and print it, page for page as its author laid it out. Reads through the content endpoint with the
 * user's token (falling back to the stored link on an old backend); a print copy has no endpoint, so it reads directly.
 */
async function printStoredPdf(source: { id?: string; url: string }): Promise<void> {
  const res = source.id ? await fetchContent({ id: source.id, url: source.url }) : await fetch(source.url);
  if (!res.ok) throw new Error(`the server said ${res.status}`);
  await printPdf(await res.blob());
}

/**
 * The server's exact rendering: ask for the rendition PDF and print it. Returns false when the server cannot render
 * this file exactly (unsupported, password protected, failed, or no rendition endpoint) — the caller then falls back
 * to drawing the file in the page, never to a silent crop.
 */
export async function printExactRendition(doc: { id: string }): Promise<boolean> {
  const info = await requestRendition(doc.id);
  if (info.state !== 'ready' || !info.url) return false;
  await printPdfUrl(info.url);
  return true;
}

/**
 * Print a file without opening it: its PDF print copy, or the PDF or picture itself. Returns false for a file the page must
 * draw first (a Word file or a spreadsheet with no print copy): print those from the viewer (or via the exact rendition).
 */
export async function printWithoutOpening(doc: { id: string; url: string; name: string; printCopyUrl: string }, route: PrintRoute): Promise<boolean> {
  if (route === 'copy') { await printStoredPdf({ url: doc.printCopyUrl }); return true; }
  if (route === 'pdf') { await printStoredPdf({ id: doc.id, url: doc.url }); return true; }
  if (route === 'image') {
    const res = await fetchContent({ id: doc.id, url: doc.url });
    if (!res.ok) throw new Error(`the server said ${res.status}`);
    const objectUrl = URL.createObjectURL(await res.blob());
    try {
      await printImage(objectUrl, doc.name);
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    }
    return true;
  }
  return false;
}
