/**
 * Text PDFs for invoices, quotes, and payslips.
 * jsPDF's standard fonts only draw WinAnsi. An em dash would throw and the
 * file would never start, so every string is sanitized first.
 */

export const PDF_SITE = 'ziminvoice.com';

export function sanitizePdfText(value: string): string {
  return String(value ?? '')
    .replaceAll('\u2014', '-')
    .replaceAll('\u2013', '-')
    .replaceAll('\u2212', '-')
    .replaceAll('\u2018', "'")
    .replaceAll('\u2019', "'")
    .replaceAll('\u201C', '"')
    .replaceAll('\u201D', '"')
    .replaceAll('\u2026', '...')
    .replaceAll('\u00A0', ' ')
    .replaceAll('\u2022', '*')
    .replace(/[^\u0000-\u00FF]/g, '');
}

export interface PdfTable {
  headers: string[];
  rows: string[][];
}

export interface PdfDocumentInput {
  title: string;
  number: string;
  businessName: string;
  businessLines: string[];
  partyLabel: string;
  partyLines: string[];
  meta: { label: string; value: string }[];
  table?: PdfTable;
  totals: { label: string; value: string }[];
  notes?: string;
  disclaimer: string;
}

export async function buildPdfBytes(input: PdfDocumentInput): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const left = 16;
  const right = pageWidth - 16;
  let y = 18;

  const draw = (value: string, x: number, yPos: number, align: 'left' | 'right' = 'left') => {
    pdf.text(sanitizePdfText(value) || ' ', x, yPos, { align });
  };

  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, pageWidth, 4, 'F');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.setTextColor(15, 23, 42);
  draw(input.businessName || 'Business', left, y);
  pdf.setFontSize(13);
  pdf.setTextColor(37, 99, 235);
  draw(input.title, right, y, 'right');
  y += 6;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105);
  draw(input.number || 'Draft', right, y, 'right');

  pdf.setTextColor(15, 23, 42);
  for (const line of input.businessLines.filter(Boolean)) {
    draw(line, left, y);
    y += 4.5;
  }
  y += 4;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(100, 116, 139);
  draw(input.partyLabel, left, y);
  y += 5;
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(10);
  for (const line of input.partyLines.filter(Boolean)) {
    draw(line, left, y);
    y += 4.5;
  }

  let metaY = 28;
  pdf.setFontSize(9);
  for (const row of input.meta) {
    pdf.setTextColor(100, 116, 139);
    draw(row.label, right - 48, metaY);
    pdf.setTextColor(15, 23, 42);
    draw(row.value, right, metaY, 'right');
    metaY += 5;
  }
  y = Math.max(y, metaY) + 6;

  if (input.table && input.table.headers.length) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    const widths = columnWidths(input.table.headers.length, right - left);
    let x = left;
    input.table.headers.forEach((header, index) => {
      draw(header, index === input.table!.headers.length - 1 ? x + widths[index] : x, y, index === 0 ? 'left' : 'right');
      x += widths[index];
    });
    y += 3;
    pdf.setDrawColor(226, 232, 240);
    pdf.line(left, y, right, y);
    y += 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(15, 23, 42);
    for (const row of input.table.rows) {
      x = left;
      const cells = row.map(
        (cell, index) => pdf.splitTextToSize(sanitizePdfText(cell), Math.max(8, widths[index] - 2)) as string[]
      );
      const rowHeight = Math.max(...cells.map((lines) => lines.length), 1) * 4 + 2;
      if (y + rowHeight > 270) {
        pdf.addPage();
        y = 18;
      }
      cells.forEach((text, index) => {
        pdf.text(text, index === 0 ? x : x + widths[index], y, {
          align: index === 0 ? 'left' : 'right',
        });
        x += widths[index];
      });
      y += rowHeight;
    }
    y += 2;
  }

  pdf.setFontSize(10);
  for (const total of input.totals) {
    pdf.setTextColor(71, 85, 105);
    draw(total.label, right - 48, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    draw(total.value, right, y, 'right');
    pdf.setFont('helvetica', 'normal');
    y += 6;
  }

  if (input.notes?.trim()) {
    y += 4;
    pdf.setFontSize(9);
    pdf.setTextColor(71, 85, 105);
    const notes = pdf.splitTextToSize(sanitizePdfText(input.notes), right - left) as string[];
    pdf.text(notes, left, y);
    y += notes.length * 4 + 4;
  }

  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  const footer = `${PDF_SITE} - ${input.disclaimer}`;
  draw(footer, left, 287);
  return new Uint8Array(pdf.output('arraybuffer'));
}

function columnWidths(count: number, width: number): number[] {
  if (count <= 1) return [width];
  const rest = (width * 0.45) / (count - 1);
  const first = width - rest * (count - 1);
  return [first, ...Array(count - 1).fill(rest)];
}

export async function downloadSalesPdf(input: {
  kind: 'invoice' | 'quote';
  number: string;
  status?: string;
  vatEnabled?: boolean;
  businessName: string;
  businessLines: string[];
  clientName: string;
  clientLines: string[];
  issueDate: string;
  secondLabel: string;
  secondDate: string;
  currency: string;
  lines: { description: string; quantity: number; price: string; tax: string; total: string }[];
  totals: { label: string; value: string }[];
  notes?: string;
  paymentInstructions?: string;
  paymentLink?: string | null;
}): Promise<void> {
  const taxInvoice = input.kind === 'invoice' && input.vatEnabled !== false && input.status !== 'paid';
  const title =
    input.kind === 'quote' ? 'Quotation' : input.status === 'paid' ? 'Receipt' : taxInvoice ? 'Tax invoice' : 'Invoice';
  const notes = [input.notes, input.paymentInstructions ? `How to pay: ${input.paymentInstructions}` : '', input.paymentLink ? `Pay online: ${input.paymentLink}` : '']
    .filter(Boolean)
    .join('\n');
  await downloadPdf(
    {
      title,
      number: input.number,
      businessName: input.businessName,
      businessLines: input.businessLines,
      partyLabel: 'Bill to',
      partyLines: [input.clientName, ...input.clientLines],
      meta: [
        { label: 'Issued', value: input.issueDate },
        { label: input.secondLabel, value: input.secondDate },
        { label: 'Status', value: input.status || 'draft' },
        { label: 'Currency', value: input.currency === 'ZWG' ? 'ZiG (ZWG)' : input.currency },
      ],
      table: {
        headers: ['Description', 'Qty', 'Price', 'VAT', 'Amount'],
        rows: input.lines.map((line) => [line.description, String(line.quantity), line.price, line.tax, line.total]),
      },
      totals: input.totals,
      notes,
      disclaimer:
        input.kind === 'quote'
          ? 'Quotation from ziminvoice.com. Not a tax invoice.'
          : 'Not a ZIMRA fiscal tax invoice.',
    },
    `${input.kind}-${input.number}.pdf`
  );
}

export async function downloadPdf(input: PdfDocumentInput, filename: string): Promise<void> {
  const bytes = await buildPdfBytes(input);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safe = sanitizePdfText(filename).replace(/[^\w.-]+/g, '-') || 'document.pdf';
  link.href = url;
  link.download = safe.endsWith('.pdf') ? safe : `${safe}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
