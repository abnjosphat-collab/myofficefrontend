// app/documents/viewer/OfficeViewers.tsx — Word (.docx) and spreadsheet files drawn inside the page. Word files are laid out as pages by
// docx-preview; spreadsheets are read by SheetJS and shown as tables, one tab per sheet. Both load their library only when a file of
// that kind is opened, so the Documents page itself stays light.
'use client';

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Button, IconButton, Notice, Segmented, Spinner } from '@/components/ui-system';
import type { DocumentFile } from '../types';
import { docxPrintCss, printHtml, printTable } from './printing';
import { useFetchedFile } from './useFetchedFile';

export type PrintHandle = MutableRefObject<(() => Promise<void>) | null>;

/** A library that refuses an encrypted file reports it in its own words; recognise those so a locked file never reads as "damaged". */
const isPasswordError = (e: unknown) => e instanceof Error && /password|encrypt|decrypt/i.test(e.message);

function Loading({ what }: { what: string }) {
  return <div role="status" className="flex items-center justify-center gap-2 p-8 font-sans text-body-sm text-ink-muted"><Spinner /> Opening {what}…</div>;
}

/**
 * A Word file drawn as its authored pages, fitted to the viewer width by default (Fit/zoom/pan in the viewer).
 * Preview scaling is a transform only — the drawing is never reflowed — and printing clones it unscaled with
 * each section on its own named page size. The exact rendition/print copy still prints ahead of this drawing.
 */
export function DocxView({ doc, printRef }: { doc: Pick<DocumentFile, 'id' | 'url' | 'name'>; printRef: PrintHandle }) {
  const { id, url, name } = doc;
  const file = useFetchedFile({ id, url }, 'buffer');
  const host = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState<{ url: string; message: string; locked: boolean } | null>(null);
  const [drawn, setDrawn] = useState<string | null>(null);
  /** null = fit the widest page to the viewer; a number = that scale (1 = 100%). */
  const [zoom, setZoom] = useState<number | null>(null);
  const zoomRef = useRef<number | null>(null);
  const [pct, setPct] = useState(100);

  // Lay the drawing out at the current scale, measured from the sections themselves (the preview wrapper
  // shrink-wraps unpredictably, so its own box is never trusted as the content size).
  const applyLayout = useCallback(() => {
    const h = host.current;
    const box = sizer.current;
    // docx-preview also injects a <style> element into the container, so the drawing wrapper is found by class.
    const wrap = box?.querySelector<HTMLElement>('.docx-wrapper') ?? null;
    if (!h || !box || !wrap) return;
    const sections = Array.from(wrap.querySelectorAll<HTMLElement>('section.docx'));
    if (!sections.length) return;
    const contentW = Math.max(...sections.map(s => s.offsetWidth));
    const top = Math.min(...sections.map(s => s.offsetTop));
    const contentH = Math.max(...sections.map(s => s.offsetTop + s.offsetHeight)) - top;
    if (!contentW || !contentH) return;
    const fit = h.clientWidth > 0 ? h.clientWidth / contentW : 1;
    const scale = zoomRef.current ?? fit;
    wrap.style.width = `${contentW}px`;
    wrap.style.transform = `scale(${scale})`;
    wrap.style.transformOrigin = 'top left';
    box.style.width = `${Math.round(contentW * scale)}px`;
    box.style.height = `${Math.round(contentH * scale)}px`;
    setPct(Math.round(scale * 100));
  }, []);

  useEffect(() => {
    const target = sizer.current;
    if (file.status !== 'ready' || !file.data || !target) return;
    let cancelled = false;
    (async () => {
      try {
        const { renderAsync } = await import('docx-preview');
        target.innerHTML = '';
        zoomRef.current = null;
        setZoom(null);
        await renderAsync(file.data!, target, target, { className: 'docx', inWrapper: true, breakPages: true, useBase64URL: true, ignoreLastRenderedPageBreak: true });
        if (cancelled) return;
        setDrawn(url);
        applyLayout();
        printRef.current = () => {
          const wrap = target.querySelector<HTMLElement>('.docx-wrapper');
          if (!wrap) return printHtml('', name);
          // The drawing at authored size, unscaled: each section prints on its own named page size.
          const sections = Array.from(wrap.querySelectorAll<HTMLElement>('section.docx'));
          const { css, pageNames } = docxPrintCss(sections.map(s => ({ width: s.offsetWidth, height: s.offsetHeight })));
          const clone = wrap.cloneNode(true) as HTMLElement;
          clone.removeAttribute('style');
          clone.querySelectorAll<HTMLElement>('section.docx').forEach((s, i) => { if (pageNames[i]) s.classList.add(pageNames[i]); });
          return printHtml(clone.outerHTML, name,
            '.docx-wrapper{background:white!important;padding:0!important;width:auto!important;height:auto!important}' +
            '.docx-wrapper>section.docx{box-shadow:none!important;margin:0!important;background:white;height:auto!important;min-height:0!important;break-after:page}' +
            '.docx-wrapper>section.docx:last-of-type{break-after:auto}' +
            '.print-foot{display:none}' + css);
        };
      } catch (e) {
        if (cancelled) return;
        const locked = isPasswordError(e);
        setProblem({ url, locked, message: locked ? 'This Word file is password protected. Download it and open it in Word with its password.' : 'This Word file could not be drawn here. It may be damaged. Download it to open it in Word.' });
      }
    })();
    return () => { cancelled = true; printRef.current = null; target.innerHTML = ''; };
  }, [file.status, file.data, url, name, printRef, applyLayout]);

  // Keep the fit honest as the viewer resizes (dialog width, rotation, window), and re-apply on zoom changes.
  useEffect(() => {
    const h = host.current;
    if (!h || drawn === null) return;
    applyLayout();
    const observer = new ResizeObserver(() => applyLayout());
    observer.observe(h);
    return () => observer.disconnect();
  }, [drawn, zoom, applyLayout]);

  if (file.status === 'error') return <Notice tone="warning" title="The file could not be opened">{file.error}</Notice>;
  if (problem?.url === url) return <Notice tone="warning" title={problem.locked ? 'This file is password protected' : 'The file could not be drawn'}>{problem.message}</Notice>;
  const stepZoom = (factor: number) => {
    const current = zoomRef.current ?? pct / 100;
    zoomRef.current = Math.min(3, Math.max(0.25, current * factor));
    setZoom(zoomRef.current);
  };
  const fitPage = () => { zoomRef.current = null; setZoom(null); };
  return (
    <div className="flex flex-col gap-2">
      {drawn !== url && <Loading what="the document" />}
      {drawn === url && (
        <div className="flex items-center gap-1" aria-label="Preview zoom">
          <IconButton icon="zoom-out" size="sm" variant="ghost" label="Zoom out" onClick={() => stepZoom(1 / 1.25)} />
          <span className="min-w-12 text-center font-sans text-caption tabular text-ink-muted">{pct}%</span>
          <IconButton icon="zoom-in" size="sm" variant="ghost" label="Zoom in" onClick={() => stepZoom(1.25)} />
          <Button size="sm" variant="ghost" disabled={zoom === null} onClick={fitPage}>Fit page</Button>
        </div>
      )}
      <div ref={host} className="max-h-[68dvh] min-h-0 w-full overflow-auto rounded-control bg-surface-muted" aria-label={`${name}, as pages`}>
        <div ref={sizer} className="relative mx-auto" />
      </div>
    </div>
  );
}

const MAX_ROWS = 1000;
const MAX_COLUMNS = 40;
interface Sheet { name: string; rows: string[][]; cut: boolean }

async function readSheets(buffer: ArrayBuffer): Promise<Sheet[]> {
  const XLSX = await import('xlsx');
  const book = XLSX.read(buffer, { type: 'array', cellDates: true });
  return book.SheetNames.map(name => {
    const all = XLSX.utils.sheet_to_json<string[]>(book.Sheets[name], { header: 1, raw: false, defval: '', blankrows: false });
    const wide = all.some(r => r.length > MAX_COLUMNS);
    return { name, rows: all.slice(0, MAX_ROWS).map(r => r.slice(0, MAX_COLUMNS).map(String)), cut: all.length > MAX_ROWS || wide };
  });
}

export function SheetView({ doc, printRef }: { doc: Pick<DocumentFile, 'id' | 'url' | 'name'>; printRef: PrintHandle }) {
  const { id, url, name } = doc;
  const file = useFetchedFile({ id, url }, 'buffer');
  const [read, setRead] = useState<{ url: string; sheets?: Sheet[]; error?: string; locked?: boolean } | null>(null);
  const [chosen, setChosen] = useState(0);

  useEffect(() => {
    if (file.status !== 'ready' || !file.data) return;
    let cancelled = false;
    readSheets(file.data)
      .then(sheets => { if (!cancelled) { setRead({ url, sheets }); setChosen(0); } })
      .catch((e: unknown) => {
        if (cancelled) return;
        const locked = isPasswordError(e);
        setRead({ url, locked, error: locked ? 'This spreadsheet is password protected. Download it and open it in Excel with its password.' : 'This spreadsheet could not be read here. It may be damaged. Download it to open it in Excel.' });
      });
    return () => { cancelled = true; };
  }, [file.status, file.data, url]);

  const mine = read?.url === url ? read : null;
  const sheet = mine?.sheets?.[chosen];
  useEffect(() => {
    printRef.current = sheet ? () => printTable(sheet.rows, `${name}: ${sheet.name}`,
      sheet.cut
        ? `Sheet “${sheet.name}” — the first ${MAX_ROWS} rows as previewed; values only, formatting is not reproduced.`
        : `Sheet “${sheet.name}” — values only; formatting is not reproduced.`) : null;
    return () => { printRef.current = null; };
  }, [sheet, name, printRef]);

  if (file.status === 'error') return <Notice tone="warning" title="The file could not be opened">{file.error}</Notice>;
  if (mine?.error) return <Notice tone="warning" title={mine.locked ? 'This file is password protected' : 'The file could not be read'}>{mine.error}</Notice>;
  if (!mine?.sheets || !sheet) return <Loading what="the spreadsheet" />;
  const sheets = mine.sheets;
  return (
    <div className="flex min-h-0 flex-col gap-3">
      {sheets.length > 1 && <Segmented label="Sheet" value={String(chosen)} onValueChange={v => setChosen(Number(v))} options={sheets.map((s, i) => ({ value: String(i), label: s.name }))} />}
      {sheet.cut && <Notice tone="info" title="Showing the first part of this sheet">Only the first {MAX_ROWS} rows and {MAX_COLUMNS} columns are drawn. Download the file to see all of it.</Notice>}
      <div className="max-h-[62dvh] overflow-auto rounded-control border border-line">
        <table className="min-w-full border-collapse font-sans text-body-sm" aria-label={`${name}, sheet ${sheet.name}`}>
          <tbody>
            {sheet.rows.length === 0 && <tr><td className="p-3 text-ink-muted">This sheet is empty.</td></tr>}
            {sheet.rows.map((row, r) => (
              <tr key={r} className={r === 0 ? 'bg-surface-muted font-medium' : 'odd:bg-surface even:bg-surface-subtle'}>
                {row.map((cell, c) => <td key={c} className="max-w-[24rem] border border-line-subtle px-2 py-1 align-top [overflow-wrap:anywhere]">{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
