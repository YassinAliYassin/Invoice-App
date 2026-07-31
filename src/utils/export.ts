/** Browser CSV download helper (Excel-friendly UTF-8 BOM). */

/**
 * Neutralise spreadsheet formula injection.
 *
 * Exported rows carry client-supplied text (names, notes, references). A cell
 * starting with `=`, `+`, `-`, `@` or a control character is executed as a
 * formula when the file is opened in Excel or Sheets, which is enough to
 * exfiltrate the rest of the sheet or prompt the reader to run something.
 * Prefixing with an apostrophe keeps the value readable and inert.
 */
export function escapeCsvCell(cell: string | number): string {
  const raw = String(cell ?? '');
  const value = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function toCsv(headers: string[], rows: (string | number)[][]): string {
  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const blob = new Blob(['\uFEFF' + toCsv(headers, rows)], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoking in the same tick cancels the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatMoney(amount: number, currency = 'USD') {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
