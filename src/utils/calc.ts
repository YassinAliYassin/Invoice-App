/**
 * Money and document maths.
 *
 * Every total that reaches storage, a PDF, or an email goes through here so
 * invoices and quotations can never disagree about the same line items, and so
 * floating point drift (0.1 + 0.2) never lands in a stored total.
 */

import {
  CURRENCY_RATES,
  CurrencyCode,
  Invoice,
  InvoiceItem,
  Payment,
} from '../types';

/** Round to cents, half-up, without the classic 1.005 -> 1.00 drift. */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface DocumentTotals {
  subtotal: number;
  taxAmount: number;
  total: number;
}

export type LineItem = Pick<InvoiceItem, 'quantity' | 'price' | 'taxRate'>;

/**
 * Totals for a set of line items. Tax is rounded per line (the way tax
 * authorities and every accounting package expect), then summed.
 */
export function calculateTotals(items: LineItem[]): DocumentTotals {
  let subtotal = 0;
  let taxAmount = 0;

  items.forEach((item) => {
    const quantity = Number(item.quantity) || 0;
    const price = Number(item.price) || 0;
    const taxRate = Number(item.taxRate) || 0;
    const lineSubtotal = roundMoney(quantity * price);
    subtotal += lineSubtotal;
    taxAmount += roundMoney(lineSubtotal * (taxRate / 100));
  });

  subtotal = roundMoney(subtotal);
  taxAmount = roundMoney(taxAmount);

  return { subtotal, taxAmount, total: roundMoney(subtotal + taxAmount) };
}

/**
 * Next sequential number for a document series, e.g. `INV-0007`.
 *
 * Timestamp-derived numbers (`INV-` + last digits of `Date.now()`) collide and
 * read as random to clients; sequential numbering is also what most tax regimes
 * require for invoices.
 */
export function nextDocumentNumber(prefix: string, existing: string[]): string {
  const pattern = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  let highest = 0;

  existing.forEach((value) => {
    const match = pattern.exec((value || '').trim());
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > highest) highest = n;
    }
  });

  return `${prefix}-${String(highest + 1).padStart(4, '0')}`;
}

/** Sum of payments recorded against an invoice, optionally excluding one payment id. */
export function paymentsForInvoice(
  payments: Payment[],
  invoiceId: string,
  excludePaymentId?: string
): number {
  return roundMoney(
    payments
      .filter((p) => p.invoiceId === invoiceId && p.id !== excludePaymentId)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );
}

/** Unpaid balance on an invoice. Never negative. */
export function invoiceBalance(invoice: Invoice, payments: Payment[]): number {
  return roundMoney(Math.max(0, invoice.total - paymentsForInvoice(payments, invoice.id)));
}

/**
 * Units of each stocked item a document consumes, keyed by inventory id.
 * Line items reference stock by SKU; unmatched SKUs are not stock-tracked.
 */
export function stockUsage(
  items: Array<Pick<InvoiceItem, 'quantity' | 'sku'>>,
  inventory: Array<{ id: string; sku: string }>
): Map<string, number> {
  const usage = new Map<string, number>();
  items.forEach((item) => {
    if (!item.sku) return;
    const stocked = inventory.find((i) => i.sku === item.sku);
    if (!stocked) return;
    usage.set(stocked.id, (usage.get(stocked.id) || 0) + (Number(item.quantity) || 0));
  });
  return usage;
}

/**
 * Stock movements needed to go from one document's usage to another's:
 * positive returns units to stock, negative takes them out.
 *
 * Expressing this as a delta is what makes editing an invoice safe — replacing
 * the old quantities rather than deducting the new ones a second time.
 */
export function stockDeltas(
  before: Map<string, number>,
  after: Map<string, number>
): Map<string, number> {
  const deltas = new Map<string, number>();
  new Set([...before.keys(), ...after.keys()]).forEach((id) => {
    const delta = (before.get(id) || 0) - (after.get(id) || 0);
    if (delta !== 0) deltas.set(id, delta);
  });
  return deltas;
}

/**
 * Convert between the currencies in `CURRENCY_RATES`.
 *
 * Those are static, indicative rates — good enough for a dashboard total, not
 * for anything a client is billed. An unknown currency is passed through
 * unchanged rather than silently scaled by a wrong rate.
 */
export function convertMoney(
  amount: number,
  from: string | undefined,
  to: string | undefined,
  rates: Record<string, number> = CURRENCY_RATES
): number {
  const source = (from || 'USD') as CurrencyCode;
  const target = (to || 'USD') as CurrencyCode;
  if (source === target) return roundMoney(amount);

  const rateFrom = rates[source];
  const rateTo = rates[target];
  if (!rateFrom || !rateTo) return roundMoney(amount);

  return roundMoney((amount / rateFrom) * rateTo);
}

/**
 * Total a set of amounts that may be held in different currencies.
 *
 * Reducing over raw `total` fields added, say, ZAR to USD and then labelled the
 * result with the business default currency — a headline number that was simply
 * wrong for anyone invoicing in more than one currency.
 */
export function sumInCurrency(
  entries: Array<{ amount: number; currency?: string }>,
  target: string,
  rates: Record<string, number> = CURRENCY_RATES
): number {
  return roundMoney(
    entries.reduce(
      (sum, entry) =>
        sum + convertMoney(Number(entry.amount) || 0, entry.currency, target, rates),
      0
    )
  );
}

/** The distinct currencies present, so the UI can flag converted figures. */
export function currenciesUsed(entries: Array<{ currency?: string }>): string[] {
  return Array.from(
    new Set(entries.map((e) => e.currency).filter((c): c is string => !!c))
  );
}

/** Local date (not UTC) as `YYYY-MM-DD`, matching the date inputs in the forms. */
export function todayIso(now: Date = new Date()): string {
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().split('T')[0];
}

/**
 * Status an invoice should hold given the payments recorded against it.
 * Drafts stay drafts; everything else follows the money, then the due date.
 */
export function resolveInvoiceStatus(
  invoice: Invoice,
  paidTotal: number,
  today: string = todayIso()
): Invoice['status'] {
  if (paidTotal >= invoice.total && invoice.total > 0) return 'paid';
  if (invoice.status === 'draft') return 'draft';
  return invoice.dueDate && invoice.dueDate < today ? 'overdue' : 'sent';
}
