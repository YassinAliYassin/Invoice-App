/**
 * Debtors aging and output VAT, grouped by the invoice currency.
 * Output VAT is the tax already stored on issued invoices. It is not a ZIMRA return.
 */

import { daysBetweenDates, roundMoney } from './billing';

export type AgingBucketId = 'current' | 'd30' | 'd60' | 'd61';

export const AGING_LABELS: Record<AgingBucketId, string> = {
  current: 'Not yet due',
  d30: '1–30 days',
  d60: '31–60 days',
  d61: '61+ days',
};

export interface AgingRow {
  id: string;
  number: string;
  clientName: string;
  currency: string;
  dueDate: string;
  balance: number;
}

export interface AgingBucket {
  id: AgingBucketId;
  label: string;
  total: number;
}

export interface CurrencyAging {
  currency: string;
  buckets: AgingBucket[];
  rows: {
    id: string;
    number: string;
    clientName: string;
    dueDate: string;
    daysOverdue: number;
    balance: number;
    bucket: AgingBucketId;
  }[];
  total: number;
}

export function agingBucket(dueDate: string, today: string): { id: AgingBucketId; daysOverdue: number } {
  if (!dueDate || dueDate >= today) return { id: 'current', daysOverdue: 0 };
  const daysOverdue = daysBetweenDates(dueDate, today);
  if (daysOverdue <= 30) return { id: 'd30', daysOverdue };
  if (daysOverdue <= 60) return { id: 'd60', daysOverdue };
  return { id: 'd61', daysOverdue };
}

export function debtorsAging(rows: AgingRow[], today: string): CurrencyAging[] {
  const byCurrency = new Map<string, CurrencyAging>();
  for (const row of rows) {
    const balance = roundMoney(row.balance);
    if (!(balance > 0)) continue;
    const currency = (row.currency || 'USD').trim().toUpperCase() || 'USD';
    const place = agingBucket(row.dueDate, today);
    let group = byCurrency.get(currency);
    if (!group) {
      group = {
        currency,
        buckets: (Object.keys(AGING_LABELS) as AgingBucketId[]).map((id) => ({
          id,
          label: AGING_LABELS[id],
          total: 0,
        })),
        rows: [],
        total: 0,
      };
      byCurrency.set(currency, group);
    }
    const bucket = group.buckets.find((item) => item.id === place.id);
    if (bucket) bucket.total = roundMoney(bucket.total + balance);
    group.total = roundMoney(group.total + balance);
    group.rows.push({
      id: row.id,
      number: row.number,
      clientName: row.clientName,
      dueDate: row.dueDate,
      daysOverdue: place.daysOverdue,
      balance,
      bucket: place.id,
    });
  }
  return [...byCurrency.values()]
    .map((group) => ({
      ...group,
      rows: group.rows.sort((a, b) => b.daysOverdue - a.daysOverdue || a.number.localeCompare(b.number)),
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export interface VatInvoice {
  issueDate: string;
  status: string;
  currency: string;
  taxAmount: number;
  vatEnabled?: boolean;
}

export interface OutputVatLine {
  currency: string;
  tax: number;
  invoices: number;
}

/** Marked-paid invoices are settled even when no payment row was recorded. */
export function countsTowardDebt(status: string): boolean {
  return status !== 'draft' && status !== 'paid';
}

/** VAT on invoices issued in YYYY-MM. Drafts are excluded. */
export function outputVatForMonth(invoices: VatInvoice[], month: string): OutputVatLine[] {
  const totals = new Map<string, OutputVatLine>();
  for (const invoice of invoices) {
    if (invoice.status === 'draft') continue;
    if (!invoice.issueDate?.startsWith(month)) continue;
    if (invoice.vatEnabled === false) continue;
    const tax = roundMoney(invoice.taxAmount);
    if (!(tax > 0)) continue;
    const currency = (invoice.currency || 'USD').trim().toUpperCase() || 'USD';
    const line = totals.get(currency) || { currency, tax: 0, invoices: 0 };
    line.tax = roundMoney(line.tax + tax);
    line.invoices += 1;
    totals.set(currency, line);
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

export interface ProfitAndLossSummary {
  month: string;
  currency: string;
  income: number;
  expenses: number;
  net: number;
  invoiceCount: number;
  expenseCount: number;
  unconverted: string[];
}

/** Monthly Profit & Loss (issued invoices vs recorded expenses) in targetCurrency. */
export function profitAndLossForMonth(input: {
  invoices: { issueDate: string; status: string; currency: string; total: number }[];
  expenses: { date: string; currency: string; amount: number }[];
  month: string;
  targetCurrency: string;
  convert: (amount: number, from: string, to: string) => number | null;
}): ProfitAndLossSummary {
  const target = (input.targetCurrency || 'USD').trim().toUpperCase() || 'USD';
  const unconverted = new Set<string>();
  let income = 0;
  let expenses = 0;
  let invoiceCount = 0;
  let expenseCount = 0;

  for (const invoice of input.invoices) {
    if (invoice.status === 'draft') continue;
    if (!invoice.issueDate?.startsWith(input.month)) continue;
    const code = (invoice.currency || target).trim().toUpperCase() || target;
    const converted = code === target ? invoice.total : input.convert(invoice.total, code, target);
    if (converted === null) {
      unconverted.add(code);
      continue;
    }
    income += converted;
    invoiceCount += 1;
  }

  for (const expense of input.expenses) {
    if (!expense.date?.startsWith(input.month)) continue;
    const code = (expense.currency || target).trim().toUpperCase() || target;
    const converted = code === target ? expense.amount : input.convert(expense.amount, code, target);
    if (converted === null) {
      unconverted.add(code);
      continue;
    }
    expenses += converted;
    expenseCount += 1;
  }

  const roundedIncome = roundMoney(income);
  const roundedExpenses = roundMoney(expenses);
  return {
    month: input.month,
    currency: target,
    income: roundedIncome,
    expenses: roundedExpenses,
    net: roundMoney(roundedIncome - roundedExpenses),
    invoiceCount,
    expenseCount,
    unconverted: [...unconverted].sort(),
  };
}
