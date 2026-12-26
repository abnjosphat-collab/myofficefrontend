// app/ppe/budget/budgetDownloads.ts — the Budget view's XLSX (Summary, Forecast by item,
// monthly quantity/cost, by section, order by size, starters, gaps, assumptions) and PDF.
// Built on the same libraries and brand as the other exports (exceljs, jsPDF,
// file-saver, EXPORT_BRAND_*), and the file name says the year and date via exportFilename.
// XLSX totals are real SUM formulas; budgetDownloads.test.ts reads them back and
// confirms they evaluate to the screen's totals.
'use client';

import { toast } from 'sonner';
import { EXPORT_BRAND_ARGB, EXPORT_BRAND_RGB, excelColumnLetter, exportFilename, saveExcelWorkbook, styleExcelHeaderRow } from '@/lib/exportUtils';
import { formatDate } from '@/lib/format';
import { perPersonPerMonth, type BudgetCalendar, type BudgetResult, type BudgetSettings } from './budgetCalc';

export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function usd(n: number): string {
  return `USD ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export interface BudgetDownloadMeta {
  year: number;
  people: number;
  useProvisional: boolean;
  /** Register headcount per section, for the By section sheet. */
  sectionPeople?: Record<string, number>;
}

const RULE_LABEL: Record<string, string> = {
  per_working_day: 'Per working day', per_week: 'Per week', per_month: 'Per month', per_year: 'Per year', matrix: 'Matrix dues',
};

function pickQtyCost(line: BudgetResult['lines'][number], m: number, useProvisional: boolean) {
  const cell = line.months[m];
  return useProvisional ? { qty: cell.qty, cost: cell.cost } : { qty: cell.qtyBase, cost: cell.costBase };
}

function lineYear(line: BudgetResult['lines'][number], useProvisional: boolean) {
  return useProvisional ? { qty: line.yearQty, cost: line.yearCost } : { qty: line.yearQtyBase, cost: line.yearCostBase };
}

type Xlsx = typeof import('exceljs');

/** Build the workbook (pure apart from the exceljs import): sheets with real SUM totals. */
export function buildBudgetWorkbook(ExcelJS: Xlsx, result: BudgetResult, calendar: BudgetCalendar, settings: BudgetSettings, meta: BudgetDownloadMeta) {
  const { year, people, useProvisional } = meta;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ozech MyOffice';
  wb.created = new Date();
  const money = (c: { numFmt?: string }) => { c.numFmt = '"USD" #,##0.00'; };

  const titleBlock = (ws: import('exceljs').Worksheet, title: string, subtitle: string, cols: number) => {
    const t = ws.addRow([title]);
    t.height = 24;
    t.getCell(1).font = { bold: true, size: 14, color: { argb: EXPORT_BRAND_ARGB } };
    ws.mergeCells(1, 1, 1, cols);
    const s = ws.addRow([subtitle]);
    s.getCell(1).font = { size: 9, italic: true, color: { argb: 'FF6B7B8E' } };
    ws.mergeCells(2, 1, 2, cols);
    ws.addRow([]);
    return 4; // first data row
  };

  // ── 1. Summary ──────────────────────────────────────────────────────────
  {
    const totalCost = useProvisional ? result.monthlyCost.reduce((a, b) => a + b, 0) : result.monthlyCostBase.reduce((a, b) => a + b, 0);
    const noPrice = result.lines.filter(l => l.noPrice).length;
    const biggest = result.byItem[0];
    const ws = wb.addWorksheet('Summary');
    const first = titleBlock(ws, `PPE Budget ${year}`, `${people} people${useProvisional ? ' (provisional starters included)' : ''} · ${formatDate(new Date())}`, 4);
    const head = ws.getRow(first);
    ['Metric', 'Value'].forEach((h, i) => { head.getCell(i + 1).value = h; });
    styleExcelHeaderRow(head);
    const rows: [string, string | number][] = [
      ['Total cost', totalCost],
      ['Lines without a price', noPrice],
      ['Budget lines', result.lines.length],
      ['People', people],
      ['Biggest line', biggest ? `${biggest.item} (${usd(useProvisional ? biggest.cost : biggest.costBase)})` : '—'],
    ];
    rows.forEach(([k, v], i) => {
      const r = ws.addRow([k, v]);
      if (i === 0 && typeof v === 'number') money(r.getCell(2));
    });
    ws.columns = [{ width: 26 }, { width: 18 }, { width: 16 }, { width: 18 }];
    const m0 = ws.rowCount + 2;
    const mh = ws.getRow(m0);
    ['Month', 'Quantity', 'Cost (USD)', 'Cumulative cost'].forEach((h, i) => { mh.getCell(i + 1).value = h; });
    styleExcelHeaderRow(mh);
    const monthly = useProvisional ? result.monthlyQty.map((q, i) => ({ q, c: result.monthlyCost[i] })) : result.monthlyQtyBase.map((q, i) => ({ q, c: result.monthlyCostBase[i] }));
    monthly.forEach((m, i) => {
      const rowNum = m0 + 1 + i;
      const r = ws.addRow([MONTH_SHORT[i], m.q, m.c, { formula: `SUM($C$${m0 + 1}:C${rowNum})` }]);
      money(r.getCell(3));
      money(r.getCell(4));
    });
    const totalRow = m0 + 13; // header at m0, 12 month rows at m0+1..m0+12, total below them
    const tr = ws.addRow(['Total', { formula: `SUM(B${m0 + 1}:B${totalRow - 1})` }, { formula: `SUM(C${m0 + 1}:C${totalRow - 1})` }, { formula: `SUM(C${m0 + 1}:C${totalRow - 1})` }]);
    tr.font = { bold: true };
    money(tr.getCell(3));
    money(tr.getCell(4));
  }

  // ── 2. Forecast by item ─────────────────────────────────────────────────
  {
    const totalCost = useProvisional ? result.monthlyCost.reduce((a, b) => a + b, 0) : result.monthlyCostBase.reduce((a, b) => a + b, 0);
    const ws = wb.addWorksheet('Forecast by item');
    const first = titleBlock(ws, `PPE Budget ${year} — forecast by item`, 'Expected use in ' + year + ', highest cost first · quantities round up per month', 8);
    const head = ws.getRow(first);
    ['Item', 'Basis', 'People', 'Per person/month', 'Unit price (USD)', 'Year qty', 'Year cost (USD)', 'Share'].forEach((h, i) => { head.getCell(i + 1).value = h; });
    styleExcelHeaderRow(head);
    ws.views = [{ state: 'frozen', ySplit: first, xSplit: 1 }];
    const settingByKey = new Map(settings.lines.map(l => [l.key, l]));
    const sorted = [...result.lines].sort((a, b) => lineYear(b, useProvisional).cost - lineYear(a, useProvisional).cost);
    sorted.forEach(line => {
      const yt = lineYear(line, useProvisional);
      const setting = settingByKey.get(line.key);
      const ppm = line.rule === 'matrix' || !setting ? 'Matrix dues' : Math.round(perPersonPerMonth(setting, calendar) * 100) / 100;
      const r = ws.addRow([
        line.item, RULE_LABEL[line.rule] ?? line.rule, line.peopleCount, ppm,
        line.unit_price ?? '', yt.qty, line.noPrice ? '' : yt.cost,
        line.noPrice || totalCost === 0 ? '' : yt.cost / totalCost,
      ]);
      money(r.getCell(5));
      money(r.getCell(7));
      r.getCell(8).numFmt = '0.0%';
    });
    const last = first + sorted.length;
    const tr = ws.addRow(['Total', '', '', '', '', { formula: `SUM(F${first + 1}:F${last})` }, { formula: `SUM(G${first + 1}:G${last})` }, totalCost === 0 ? '' : 1]);
    tr.font = { bold: true };
    money(tr.getCell(7));
    tr.getCell(8).numFmt = '0.0%';
    ws.columns = [{ width: 28 }, { width: 16 }, { width: 10 }, { width: 17 }, { width: 17 }, { width: 12 }, { width: 17 }, { width: 10 }];
  }

  // ── 3. Monthly quantity and cost by item (one narrow sheet each) ───────
  const monthlySheet = (name: string, subtitle: string, pick: 'qty' | 'cost') => {
    const ws = wb.addWorksheet(name);
    const cols = 1 + 12 + 1;
    const first = titleBlock(ws, `PPE Budget ${year} — ${name.toLowerCase()}`, subtitle, cols);
    const head = ws.getRow(first);
    ['Item', ...MONTH_SHORT, pick === 'qty' ? 'Year qty' : 'Year cost (USD)'].forEach((h, i) => { head.getCell(i + 1).value = h; });
    styleExcelHeaderRow(head);
    ws.views = [{ state: 'frozen', ySplit: first, xSplit: 1 }];
    result.lines.forEach((line, li) => {
      const rowNum = first + 1 + li;
      const vals: (string | number | { formula: string })[] = [line.item];
      for (let m = 0; m < 12; m++) vals.push(pickQtyCost(line, m, useProvisional)[pick]);
      const cells = Array.from({ length: 12 }, (_, m) => `${excelColumnLetter(2 + m)}${rowNum}`);
      const r = ws.addRow([...vals, { formula: `SUM(${cells.join(',')})` }]);
      if (pick === 'cost') for (let c = 2; c <= cols; c++) money(r.getCell(c));
    });
    ws.columns = [{ width: 28 }, ...Array.from({ length: cols - 1 }, () => ({ width: 12 }))];
    return ws;
  };
  monthlySheet('Monthly quantity by item', 'Units needed each month, rounded up per month', 'qty');
  monthlySheet('Monthly cost by item', 'Cost each month in USD (lines without a price cost 0)', 'cost');

  // ── 4. By section ───────────────────────────────────────────────────────
  {
    const totalCost = useProvisional ? result.monthlyCost.reduce((a, b) => a + b, 0) : result.monthlyCostBase.reduce((a, b) => a + b, 0);
    const ws = wb.addWorksheet('By section');
    const first = titleBlock(ws, `PPE Budget ${year} — by section`, 'Consumables split by qualifying headcount; card items by holder section', 5);
    const head = ws.getRow(first);
    ['Section', 'People', 'Quantity', 'Cost (USD)', 'Share'].forEach((h, i) => { head.getCell(i + 1).value = h; });
    styleExcelHeaderRow(head);
    ws.views = [{ state: 'frozen', ySplit: first, xSplit: 1 }];
    const rows = [...result.bySection]
      .map(s => ({
        section: s.section,
        qty: useProvisional ? s.qty : s.qtyBase,
        cost: useProvisional ? s.cost : s.costBase,
      }))
      .sort((a, b) => b.cost - a.cost);
    rows.forEach(s => {
      const r = ws.addRow([s.section, meta.sectionPeople?.[s.section] ?? '', s.qty, Math.round(s.cost * 100) / 100, totalCost === 0 ? '' : s.cost / totalCost]);
      money(r.getCell(4));
      r.getCell(5).numFmt = '0.0%';
    });
    ws.columns = [{ width: 24 }, { width: 10 }, { width: 14 }, { width: 18 }, { width: 10 }];
  }

  // ── 5. Order by size (card items) ───────────────────────────────────────
  {
    const ws = wb.addWorksheet('Order by size');
    const first = titleBlock(ws, `PPE Budget ${year} — order by size`, 'Card items with each holder’s last size (boots, worksuits)', 4);
    const head = ws.getRow(first);
    ['Item', 'Holder', 'Size', 'Quantity'].forEach((h, i) => { head.getCell(i + 1).value = h; });
    styleExcelHeaderRow(head);
    ws.views = [{ state: 'frozen', ySplit: first }];
    for (const line of result.lines) {
      if (line.kind !== 'card') continue;
      for (const s of line.sizes) ws.addRow([line.item, s.personName, s.size || '—', s.qty]);
    }
    ws.columns = [{ width: 24 }, { width: 26 }, { width: 10 }, { width: 12 }];
  }

  // ── 5. New starters ─────────────────────────────────────────────────────
  {
    const ws = wb.addWorksheet('New starters');
    const first = titleBlock(ws, `PPE Budget ${year} — new starters`, 'Kit: ' + (result.starterKit.join(', ') || 'none'), 5);
    const head = ws.getRow(first);
    ['Group', 'Count', 'Start month', 'Boilermakers', 'Kit quantity each'].forEach((h, i) => { head.getCell(i + 1).value = h; });
    styleExcelHeaderRow(head);
    const groups: [string, BudgetSettings['confirmed']][] = [['Confirmed', settings.confirmed], ['Provisional', settings.provisional]];
    for (const [label, g] of groups) {
      ws.addRow([label, g.count, MONTH_SHORT[g.start_month - 1], g.boilermakers, result.starterKit.length]);
    }
    ws.columns = [{ width: 14 }, { width: 10 }, { width: 13 }, { width: 14 }, { width: 18 }];
  }

  // ── 6. Gaps ─────────────────────────────────────────────────────────────
  {
    const ws = wb.addWorksheet('Gaps');
    const first = titleBlock(ws, `PPE Budget ${year} — gaps`, settings.add_gaps_in_january ? 'Added in January: yes' : 'Added in January: no', 4);
    const head = ws.getRow(first);
    ['Person', 'Job title', 'Missing type', 'Added in January'].forEach((h, i) => { head.getCell(i + 1).value = h; });
    styleExcelHeaderRow(head);
    for (const g of result.gaps) ws.addRow([g.personName, g.title, g.type, settings.add_gaps_in_january ? 'Yes' : 'No']);
    ws.columns = [{ width: 26 }, { width: 22 }, { width: 20 }, { width: 16 }];
  }

  // ── 7. Assumptions ──────────────────────────────────────────────────────
  {
    const ws = wb.addWorksheet('Assumptions');
    const first = titleBlock(ws, `PPE Budget ${year} — assumptions`, 'Same strings the screen shows', 1);
    void first;
    for (const a of result.assumptions) ws.addRow([a]);
    ws.getColumn(1).width = 140;
  }

  return wb;
}

export async function downloadBudgetXlsx(result: BudgetResult, calendar: BudgetCalendar, settings: BudgetSettings, meta: BudgetDownloadMeta): Promise<boolean> {
  try {
    const ExcelJS = (await import('exceljs')).default;
    const wb = buildBudgetWorkbook(ExcelJS, result, calendar, settings, meta);
    await saveExcelWorkbook(wb, `${exportFilename(`PPE_Budget_${meta.year}`)}.xlsx`);
    toast.success('Budget Excel downloaded.');
    return true;
  } catch (err) {
    toast.error(`Download failed: ${(err as Error).message}`);
    return false;
  }
}

/** Render a Recharts SVG element to a PNG data URL for the PDF. */
export async function svgToPng(svg: SVGSVGElement): Promise<string> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const rect = svg.getBoundingClientRect();
  clone.setAttribute('width', String(Math.max(1, Math.round(rect.width || 600))));
  clone.setAttribute('height', String(Math.max(1, Math.round(rect.height || 240))));
  const text = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('chart image failed to load'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 600;
    canvas.height = img.naturalHeight || 240;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface BudgetChartImages {
  monthlyCost: string;
  ranked: string;
}

export async function downloadBudgetPdf(
  result: BudgetResult,
  settings: BudgetSettings,
  meta: BudgetDownloadMeta,
  images: BudgetChartImages,
): Promise<boolean> {
  try {
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const { year, people, useProvisional } = meta;
    const totalCost = useProvisional ? result.monthlyCost.reduce((a, b) => a + b, 0) : result.monthlyCostBase.reduce((a, b) => a + b, 0);
    const noPrice = result.lines.filter(l => l.noPrice).length;
    const biggest = result.byItem[0];
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    let y = 12;

    doc.setFontSize(14);
    doc.setTextColor(...EXPORT_BRAND_RGB);
    doc.setFont('helvetica', 'bold');
    doc.text(`PPE Budget ${year}`, 14, y);
    y += 6;
    doc.setFontSize(9);
    doc.setTextColor(90, 100, 110);
    doc.setFont('helvetica', 'normal');
    doc.text(`${formatDate(new Date())} · ${people} people${useProvisional ? ' (provisional starters included)' : ''}`, 14, y);
    y += 6;
    doc.setFontSize(10);
    doc.setTextColor(20, 30, 40);
    doc.text(`Total cost ${usd(totalCost)}${noPrice > 0 ? `  ·  +${noPrice} line${noPrice === 1 ? '' : 's'} without a price` : ''}  ·  ${result.lines.length} lines  ·  Biggest line: ${biggest ? `${biggest.item} (${usd(useProvisional ? biggest.cost : biggest.costBase)})` : '—'}`, 14, y);
    y += 8;

    const imgWidth = (pageWidth - 42) / 2;
    doc.addImage(images.monthlyCost, 'PNG', 14, y, imgWidth, imgWidth * 0.42);
    doc.addImage(images.ranked, 'PNG', 28 + imgWidth, y, imgWidth, imgWidth * 0.42);
    y += imgWidth * 0.42 + 8;

    doc.setFontSize(11);
    doc.setTextColor(...EXPORT_BRAND_RGB);
    doc.setFont('helvetica', 'bold');
    doc.text('Monthly grid (cost, USD)', 14, y);
    y += 2;
    const head = [['Item', ...MONTH_SHORT, 'Year']];
    const body = result.lines.map(l => {
      const cells = [l.item];
      for (let m = 0; m < 12; m++) cells.push(String(Math.round((useProvisional ? l.months[m].cost : l.months[m].costBase) * 100) / 100));
      const yt = lineYear(l, useProvisional);
      cells.push(String(Math.round(yt.cost * 100) / 100));
      return cells;
    });
    autoTable(doc, {
      startY: y,
      head, body,
      styles: { fontSize: 6.5, cellPadding: 1.5 },
      headStyles: { fillColor: EXPORT_BRAND_RGB, textColor: 255, fontStyle: 'bold', fontSize: 6.5 },
      alternateRowStyles: { fillColor: [245, 248, 252] },
      margin: { left: 14, right: 14 },
      showHead: 'everyPage',
    });

    doc.addPage('a4', 'landscape');
    let y2 = 12;
    doc.setFontSize(11);
    doc.setTextColor(...EXPORT_BRAND_RGB);
    doc.setFont('helvetica', 'bold');
    doc.text('Assumptions', 14, y2);
    y2 += 6;
    doc.setFontSize(8.5);
    doc.setTextColor(40, 50, 60);
    doc.setFont('helvetica', 'normal');
    for (const a of result.assumptions) {
      const wrapped = doc.splitTextToSize(`• ${a}`, pageWidth - 28);
      if (y2 + wrapped.length * 4.5 > 195) { doc.addPage('a4', 'landscape'); y2 = 12; }
      doc.text(wrapped, 14, y2);
      y2 += wrapped.length * 4.5 + 2;
    }
    void settings;

    doc.save(`${exportFilename(`PPE_Budget_${year}`)}.pdf`);
    toast.success('Budget PDF downloaded.');
    return true;
  } catch (err) {
    toast.error(`Download failed: ${(err as Error).message}`);
    return false;
  }
}
