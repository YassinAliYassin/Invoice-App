import { Invoice, Payment } from '../types';
import { minorUnits } from './currencies';
import { roundMoney } from './billing';

export interface StatementLedgerEntry {
  id: string;
  date: string;
  kind: 'invoice' | 'payment';
  reference: string;
  description: string;
  currency: string;
  debit: number;
  credit: number;
}

export interface StatementSummary {
  invoices: Invoice[];
  payments: Payment[];
  ledger: StatementLedgerEntry[];
  totalBilled: number;
  totalCredited: number;
  balanceOutstanding: number;
  unconverted: string[];
  mixedCurrencies: boolean;
}

type ConvertFn = (amount: number, from: string, to: string) => number | null;

function dateOnly(value: string | undefined): string {
  return (value || '').slice(0, 10);
}

function inDateRange(value: string | undefined, startDate: string, endDate: string): boolean {
  const iso = dateOnly(value);
  if (!iso) return false;
  if (startDate && iso < startDate) return false;
  if (endDate && iso > endDate) return false;
  return true;
}

/**
 * Shared statement calculation for both the screen and the printable template.
 * Draft invoices are excluded because they have not been issued to the customer.
 * Totals are converted into targetCurrency while ledger rows retain their original currency.
 */
export function buildClientStatement(input: {
  clientId: string;
  invoices: Invoice[];
  payments: Payment[];
  startDate: string;
  endDate: string;
  targetCurrency: string;
  convert: ConvertFn;
}): StatementSummary {
  const target = (input.targetCurrency || 'USD').trim().toUpperCase() || 'USD';
  const digits = minorUnits(target);
  const allInvoiceCurrencies = new Map<string, string>();
  for (const inv of input.invoices) {
    allInvoiceCurrencies.set(inv.id, (inv.currency || target).trim().toUpperCase() || target);
  }

  const invoices = input.invoices.filter(
    (inv) =>
      inv.clientId === input.clientId &&
      inv.status !== 'draft' &&
      inDateRange(inv.issueDate, input.startDate, input.endDate)
  );
  const payments = input.payments.filter(
    (pay) =>
      pay.clientId === input.clientId &&
      inDateRange(pay.paymentDate, input.startDate, input.endDate)
  );

  const unconvertedSet = new Set<string>();
  const seenCurrencies = new Set<string>();
  let totalBilled = 0;
  let totalCredited = 0;

  const ledger: StatementLedgerEntry[] = [];

  for (const inv of invoices) {
    const code = (inv.currency || target).trim().toUpperCase() || target;
    seenCurrencies.add(code);
    const converted = code === target ? inv.total : input.convert(inv.total, code, target);
    if (converted === null) unconvertedSet.add(code);
    else totalBilled += converted;

    ledger.push({
      id: `inv-${inv.id}`,
      date: dateOnly(inv.issueDate),
      kind: 'invoice',
      reference: inv.invoiceNumber,
      description: `Invoice ${inv.invoiceNumber}`,
      currency: code,
      debit: inv.total,
      credit: 0,
    });
  }

  for (const pay of payments) {
    const code = allInvoiceCurrencies.get(pay.invoiceId) || target;
    seenCurrencies.add(code);
    const converted = code === target ? pay.amount : input.convert(pay.amount, code, target);
    if (converted === null) unconvertedSet.add(code);
    else totalCredited += converted;

    const invLabel = pay.invoiceNumber ? ` (${pay.invoiceNumber})` : '';
    const refLabel = pay.reference ? ` · Ref ${pay.reference}` : '';
    ledger.push({
      id: `pay-${pay.id}`,
      date: dateOnly(pay.paymentDate),
      kind: 'payment',
      reference: pay.reference || pay.invoiceNumber || '',
      description: `Payment via ${pay.paymentMethod}${invLabel}${refLabel}`,
      currency: code,
      debit: 0,
      credit: pay.amount,
    });
  }

  ledger.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.kind === b.kind ? a.reference.localeCompare(b.reference) : a.kind === 'invoice' ? -1 : 1)
  );

  const billed = roundMoney(totalBilled, digits);
  const credited = roundMoney(totalCredited, digits);
  return {
    invoices,
    payments,
    ledger,
    totalBilled: billed,
    totalCredited: credited,
    balanceOutstanding: roundMoney(billed - credited, digits),
    unconverted: [...unconvertedSet].sort(),
    mixedCurrencies: seenCurrencies.size > 1 || (seenCurrencies.size === 1 && !seenCurrencies.has(target)),
  };
}
