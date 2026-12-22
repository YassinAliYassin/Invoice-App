/** Browser CSV download helper (Excel-friendly UTF-8 BOM). */

import { formatMoney as formatCurrencyMoney } from './currencies';

/** Neutralize spreadsheet formula injection (CWE-1236) on text cells without altering numbers. */
export function sanitizeCsvCell(cell: string | number): string {
  if (typeof cell === 'number') return Number.isFinite(cell) ? String(cell) : '';
  const text = String(cell ?? '');
  const neutralized = /^[ \t]*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  if (/[",\n\r]/.test(neutralized)) return `"${neutralized.replace(/"/g, '""')}"`;
  return neutralized;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** @deprecated Import formatMoney from './currencies' instead. */
export function formatMoney(amount: number, currency = 'USD') {
  return formatCurrencyMoney(amount, currency);
}
