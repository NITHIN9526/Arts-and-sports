import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { jsPDF } from 'jspdf';
import { formatDateTime } from './utils';

function sanitizeCsvCell(raw: any): string {
  const str = raw == null ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const exportToCSV = (data: any[], columns: { header: string; key: string }[], filename: string) => {
  const headerLine = columns.map((c) => sanitizeCsvCell(c.header)).join(',');
  const rows = data.map((item) => columns.map((c) => sanitizeCsvCell(item[c.key] ?? '')).join(','));
  const csv = [headerLine, ...rows].join('\r\n');
  saveAs(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }), `${filename}.csv`);
};

export const exportToExcel = async (data: any[], columns: { header: string; key: string }[], filename: string) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.columns = columns.map(c => ({ header: c.header, key: c.key, width: 24 }));
  data.forEach(item => sheet.addRow(Object.fromEntries(columns.map(c => [c.key, item[c.key] ?? '']))));
  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer as BlobPart], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), `${filename}.xlsx`);
};

export const exportToPDF = (data: any[], columns: { header: string; key: string }[], filename: string, title: string, filters: string = '') => {
  // Calculate approximate width needed for columns based on text length
  let totalEstimatedWidth = 0;
  const colWidths = columns.map(col => {
    let maxLen = col.header.length;
    data.forEach(item => {
      const val = item[col.key] != null ? String(item[col.key]) : '';
      if (val.length > maxLen) maxLen = val.length;
    });
    // estimate 2.2 mm per character + padding
    const est = Math.min(maxLen * 2.2 + 5, 80); // Cap width to 80mm
    totalEstimatedWidth += est;
    return { ...col, width: est };
  });

  // Determine orientation dynamically based on required space
  const orientation = totalEstimatedWidth > 190 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  
  // Distribute any remaining space proportionally to avoid columns falling short of page width
  if (totalEstimatedWidth > 0) {
    const extraSpace = (pageWidth - 2 * margin) - totalEstimatedWidth;
    colWidths.forEach(col => {
      col.width += extraSpace * (col.width / totalEstimatedWidth);
    });
  }
  
  let y = margin;

  // Title
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text(title, margin, y);
  y += 8;

  // Meta info
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Generated: ${formatDateTime(new Date().toISOString())}`, margin, y);
  y += 5;
  doc.text(`Selected Records: ${data.length}`, margin, y);
  y += 5;
  if (filters) {
    doc.text(`Filters: ${filters}`, margin, y);
    y += 5;
  }
  y += 5;

  // Draw table header
  const drawHeader = (startY: number) => {
    let x = margin;
    doc.setFontSize(10);
    doc.setFont("helvetica", "bold");
    doc.setFillColor(240, 240, 240);
    doc.rect(margin, startY - 5, pageWidth - 2 * margin, 8, 'F');
    colWidths.forEach(col => {
      doc.text(col.header, x, startY);
      x += col.width;
    });
    return startY + 8;
  };

  y = drawHeader(y);

  // Draw rows
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  
  data.forEach((item, index) => {
    // Estimate row height based on text wrapping
    let maxLines = 1;
    const rowValues = colWidths.map(col => {
      const val = item[col.key] != null ? String(item[col.key]) : '';
      const lines = doc.splitTextToSize(val, col.width - 2);
      if (lines.length > maxLines) maxLines = lines.length;
      return lines;
    });
    
    const rowHeight = maxLines * 5 + 2;

    // Check for page break BEFORE drawing the row to keep row details intact
    if (y + rowHeight > pageHeight - margin) {
      doc.addPage();
      y = margin + 5;
      y = drawHeader(y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
    }

    let x = margin;
    rowValues.forEach((lines, i) => {
      doc.text(lines, x, y);
      x += colWidths[i].width;
    });
    
    y += rowHeight;
    
    // Draw horizontal line separator
    doc.setDrawColor(220, 220, 220);
    doc.line(margin, y - 2, pageWidth - margin, y - 2);
    y += 3;
  });

  // Add Page numbers
  const totalPages = (doc.internal as any).getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin - 20, pageHeight - 8);
  }

  doc.save(`${filename}.pdf`);
};

