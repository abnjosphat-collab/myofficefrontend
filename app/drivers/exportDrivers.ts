// app/drivers/exportDrivers.ts — the drivers registry's own Excel and PDF exports. The PDF turns every
// phone number into a clickable tel: link. Moved out of page.tsx unchanged.
import { toast } from 'sonner';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { EXPORT_PDF_HEAD_STYLES, pdfBrandBand, pdfPageFooter, saveExcelWorkbook, styleExcelHeaderRow, exportFilename } from '@/lib/exportUtils';
import type { Driver } from './types';
import { formatDate, formatDateTime } from '@/lib/format';

export async function exportExcel(drivers: Driver[]) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Authorised Drivers');
  ws.columns = [
    { header: 'Full Name', key: 'name', width: 28 },
    { header: 'Phone Number(s)', key: 'phones', width: 30 },
    { header: 'Department', key: 'dept', width: 18 },
    { header: 'License Class', key: 'class', width: 14 },
    { header: 'License Expiry', key: 'expiry', width: 16 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Notes', key: 'notes', width: 32 },
  ];
  styleExcelHeaderRow(ws.getRow(1));
  drivers.forEach(d => ws.addRow({
    name: d.full_name, phones: (d.phone_numbers || []).join(' / '),
    dept: d.department || '', class: d.license_class || '',
    expiry: d.license_expiry || '', status: d.status, notes: d.notes || '',
  }));
  await saveExcelWorkbook(wb, `${exportFilename('Authorised_Drivers')}.xlsx`);
  toast.success('Excel downloaded');
}

export function exportPDF(drivers: Driver[], filterLabel: string) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  pdfBrandBand(doc, 'Authorised Drivers Registry', `Generated: ${formatDateTime(new Date())}  ·  ${filterLabel}  ·  ${drivers.length} driver${drivers.length !== 1 ? 's' : ''}`);

  const phonePositions: { x: number; y: number; w: number; h: number; tel: string }[] = [];
  const body = drivers.map(d => [
    d.full_name, (d.phone_numbers || []).join('\n'), d.department || '—', d.license_class || '—',
    d.license_expiry ? formatDate(new Date(d.license_expiry)) : '—', d.status.toUpperCase(), d.notes || '',
  ]);

  autoTable(doc, {
    startY: 26,
    head: [['Full Name', 'Phone Number(s)', 'Department', 'Licence Class', 'Expiry', 'Status', 'Notes']],
    body,
    styles: { fontSize: 8.5, cellPadding: { top: 3, right: 4, bottom: 3, left: 4 }, textColor: [30, 30, 30], lineColor: [220, 230, 240], lineWidth: 0.25 },
    headStyles: EXPORT_PDF_HEAD_STYLES,
    alternateRowStyles: { fillColor: [245, 249, 253] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 44 }, 1: { cellWidth: 46, textColor: [30, 90, 160] }, 2: { cellWidth: 32 }, 3: { cellWidth: 24 }, 4: { cellWidth: 22 }, 5: { cellWidth: 20, halign: 'center', fontStyle: 'bold' }, 6: { cellWidth: 'auto' } },
    didDrawCell(data) {
      if (data.section === 'body' && data.column.index === 1) {
        const driver = drivers[data.row.index];
        if (!driver) return;
        const phones = driver.phone_numbers || [];
        if (phones.length === 0) return;
        const lineH = data.cell.height / Math.max(phones.length, 1);
        phones.forEach((phone, i) => {
          const raw = phone.replace(/\s/g, '');
          if (!raw) return;
          phonePositions.push({ x: data.cell.x, y: data.cell.y + i * lineH, w: data.cell.width, h: lineH, tel: `tel:${raw}` });
        });
      }
    },
    margin: { left: 14, right: 14 },
  });

  phonePositions.forEach(pos => doc.link(pos.x, pos.y, pos.w, pos.h, { url: pos.tel }));

  pdfPageFooter(doc, 'Ozech MyOffice — Confidential');

  doc.save(`${exportFilename('Authorised_Drivers')}.pdf`);
  toast.success('PDF downloaded — phone numbers are clickable links');
}
