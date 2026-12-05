import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { parseBlocks, type Inline } from './chat-markdown';
import { escapeCsvCell } from './csv';

/** "Trang i/n" at the bottom right of every page; call once the content is complete. */
function numberPages(doc: jsPDF) {
  const total = doc.getNumberOfPages();
  const { width, height } = doc.internal.pageSize;
  doc.setFontSize(7.5);
  doc.setTextColor(120);
  for (let page = 1; page <= total; page += 1) {
    doc.setPage(page);
    doc.text(`Trang ${page}/${total}`, width - 14, height - 7, { align: 'right' });
  }
  doc.setTextColor(0);
}

export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

const PDF_FONT = 'NotoSans';
const PDF_FONT_FILE = 'NotoSans-Regular.ttf';

async function createReportPdf(orientation: 'landscape' | 'portrait') {
  // The built-in PDF fonts cannot render Vietnamese. Load the bundled TTF only on export.
  const response = await fetch(`/fonts/${PDF_FONT_FILE}`);
  if (!response.ok) throw new Error('Không tải được phông chữ báo cáo PDF');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8_192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8_192)));
  }
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true });
  doc.addFileToVFS(PDF_FONT_FILE, btoa(chunks.join('')));
  doc.addFont(PDF_FONT_FILE, PDF_FONT, 'normal');
  doc.setFont(PDF_FONT);
  return doc;
}

export function exportToCsv(
  data: Record<string, unknown>[],
  columns: ExportColumn[],
  filename: string,
) {
  const lines = [
    columns.map((column) => escapeCsvCell(column.header)).join(','),
    ...data.map((row) => columns.map((column) => escapeCsvCell(row[column.key])).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export async function exportToPdf(
  data: Record<string, unknown>[],
  columns: ExportColumn[],
  title: string,
  filename: string,
) {
  const doc = await createReportPdf('landscape');

  doc.setFontSize(16);
  doc.text(title, 14, 18);

  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text(`Xuất lúc: ${new Date().toLocaleString('vi-VN')}`, 14, 25);
  doc.setTextColor(0);

  const head = [columns.map((c) => c.header)];
  const body = data.map((row) => columns.map((c) => String(row[c.key] ?? '')));

  autoTable(doc, {
    startY: 30,
    head,
    body,
    styles: { font: PDF_FONT, fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'normal' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14 },
  });

  numberPages(doc);
  doc.save(`${filename}.pdf`);
}

export interface SummaryReportData {
  title: string;
  dateRange: string;
  kpis: { label: string; value: string | number }[];
  sections: {
    title: string;
    columns: ExportColumn[];
    data: Record<string, unknown>[];
  }[];
}

export async function exportSummaryReport(report: SummaryReportData) {
  const doc = await createReportPdf('portrait');
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, pageW, 35, 'F');
  doc.setTextColor(255);
  doc.setFontSize(18);
  doc.text(report.title, 14, 18);
  doc.setFontSize(9);
  doc.text(`${report.dateRange} — Xuất lúc: ${new Date().toLocaleString('vi-VN')}`, 14, 27);
  doc.setTextColor(0);

  let y = 42;

  doc.setFontSize(11);
  doc.text('Chỉ số chính', 14, y);
  y += 6;

  const kpiCols = Math.min(report.kpis.length, 4);
  const kpiW = (pageW - 28) / kpiCols;
  report.kpis.forEach((kpi, i) => {
    const col = i % kpiCols;
    const row = Math.floor(i / kpiCols);
    const x = 14 + col * kpiW;
    const ky = y + row * 16;

    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, ky, kpiW - 3, 14, 2, 2, 'F');
    doc.setFontSize(7);
    doc.setTextColor(100);
    doc.text(kpi.label, x + 3, ky + 5);
    doc.setFontSize(11);
    doc.setTextColor(0);
    doc.text(String(kpi.value), x + 3, ky + 11);
  });

  y += Math.ceil(report.kpis.length / kpiCols) * 16 + 8;

  for (const section of report.sections) {
    if (y > 250) {
      doc.addPage();
      y = 15;
    }

    doc.setFontSize(11);
    doc.setTextColor(79, 70, 229);
    doc.text(section.title, 14, y);
    doc.setTextColor(0);
    y += 3;

    const head = [section.columns.map(c => c.header)];
    const body = section.data.map(row => section.columns.map(c => String(row[c.key] ?? '')));

    autoTable(doc, {
      startY: y,
      head,
      body,
      styles: { font: PDF_FONT, fontSize: 7, cellPadding: 1.5 },
      headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'normal', fontSize: 7 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: 14, right: 14, bottom: 14 },
    });

    y = (doc as any).lastAutoTable?.finalY + 8 || y + 40;
  }

  doc.setFontSize(7);
  doc.setTextColor(150);
  doc.text('Báo cáo tự động từ hệ thống SmartBook', 14, doc.internal.pageSize.getHeight() - 7);
  numberPages(doc);

  doc.save(`${report.title.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

const plainText = (runs: Inline[]): string => runs.map((run) =>
  run.type === 'bold' ? plainText(run.children) : run.type === 'link' ? run.label : run.type === 'record' ? run.code : run.text,
).join('').replace(/(?<!\w)\*(?!\s)([^*]+?)\*(?!\w)/g, '$1'); // the chat parser leaves *italics* as text

/** An AI report (the chat's markdown subset) as an A4 PDF with selectable Vietnamese text.
 *  shortcut: only the regular NotoSans is bundled, so inline bold prints as regular; add the bold TTF if that matters. */
export async function exportMarkdownPdf(markdown: string, title: string, filename: string) {
  const doc = await createReportPdf('portrait');
  const margin = 16;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  const bottom = doc.internal.pageSize.getHeight() - margin;
  let y = 20;
  const write = (text: string, size = 10.5, indent = 0, marker = '') => {
    doc.setFontSize(size);
    const lineHeight = size * 0.52;
    (doc.splitTextToSize(text, width - indent) as string[]).forEach((line, index) => {
      if (y > bottom) { doc.addPage(); y = 20; }
      if (index === 0 && marker) doc.text(marker, margin + 2, y);
      doc.text(line, margin + indent, y);
      y += lineHeight;
    });
  };
  const heading = (text: string) => {
    y += 1.5;
    doc.setTextColor(47, 85, 151);
    write(text, 12.5);
    doc.setTextColor(0);
    y += 1;
  };

  write(title, 15);
  y += 4;
  for (const block of parseBlocks(markdown)) {
    if (block.type === 'gap') y += 2;
    else if (block.type === 'heading') heading(plainText(block.inline));
    // models often write a section title as a line that is only bold
    else if (block.type === 'paragraph' && block.inline.length === 1 && block.inline[0].type === 'bold') heading(plainText(block.inline));
    else if (block.type === 'paragraph') write(plainText(block.inline));
    else if (block.type === 'list') block.items.forEach((item, i) => write(plainText(item), 10.5, block.ordered ? 10 : 7, block.ordered ? `${i + 1}.` : '•'));
    else {
      autoTable(doc, {
        startY: y,
        head: [block.head.map(plainText)],
        body: block.rows.map((row) => row.map(plainText)),
        styles: { font: PDF_FONT, fontSize: 9, cellPadding: 2 },
        headStyles: { fillColor: [47, 85, 151], textColor: 255, fontStyle: 'normal' },
        margin: { left: margin, right: margin },
      });
      y = (doc as any).lastAutoTable.finalY + 6;
    }
  }
  numberPages(doc);
  doc.save(`${filename}.pdf`);
}
