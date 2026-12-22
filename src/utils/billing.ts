/**
 * Pure billing helpers shared by the UI, persistence, and tests.
 * Money is rounded to cents so line totals and payments stay consistent.
 */

import { minorUnits } from './currencies';

export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue';

export interface LineDraft {
  description: string;
  quantity: number;
  price: number;
  taxRate: number;
  /** Percent taken off the line before tax. Omitted means no discount. */
  discountPercent?: number;
  id?: string;
  sku?: string;
}

export interface VatBucket {
  rate: number;
  taxable: number;
  tax: number;
}

export type RepeatInterval = 'weekly' | 'monthly';

export interface RepeatRule {
  interval: RepeatInterval;
  nextDate: string;
  active: boolean;
}

export interface StockRow {
  id: string;
  sku: string;
  quantity: number;
  type?: string;
  updatedAt?: string;
}

/** Keep an explicit 0. `value || fallback` treats 0% tax as missing. */
export function rateOr(value: number | null | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function roundMoney(amount: number, fractionDigits = 2): number {
  if (!Number.isFinite(amount)) return 0;
  const digits = Number.isFinite(fractionDigits)
    ? Math.max(0, Math.min(6, Math.floor(fractionDigits)))
    : 2;
  const factor = 10 ** digits;
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

export function clampDiscount(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/** Net amount after discount, before tax. Quantity may be negative for a credit. */
export function lineNet(item: Pick<LineDraft, 'quantity' | 'price' | 'discountPercent'>): number {
  return item.quantity * item.price * (1 - clampDiscount(item.discountPercent) / 100);
}

export function lineAmounts(
  item: Pick<LineDraft, 'quantity' | 'price' | 'discountPercent' | 'taxRate'>,
  vatEnabled = true,
  fractionDigits = 2
): { net: number; tax: number; total: number } {
  const net = roundMoney(lineNet(item), fractionDigits);
  const tax = vatEnabled ? roundMoney(net * ((Number(item.taxRate) || 0) / 100), fractionDigits) : 0;
  return {
    net,
    tax,
    total: roundMoney(net + tax, fractionDigits),
  };
}

export function computeDocumentTotals(
  items: LineDraft[],
  options?: { vatEnabled?: boolean; fractionDigits?: number }
): {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
  vatBreakdown: VatBucket[];
} {
  const vatOn = options?.vatEnabled !== false;
  const digits = options?.fractionDigits ?? 2;
  let subtotal = 0;
  let discountAmount = 0;
  let taxAmount = 0;
  const buckets = new Map<number, { taxable: number; tax: number }>();

  // Round each line the same way the printed row does, then add those cents up.
  for (const item of items) {
    const amounts = lineAmounts(item, vatOn, digits);
    const gross = roundMoney(item.quantity * item.price, digits);
    subtotal += amounts.net;
    discountAmount += roundMoney(gross - amounts.net, digits);
    taxAmount += amounts.tax;
    if (vatOn) {
      const rate = Number(item.taxRate) || 0;
      const bucket = buckets.get(rate) || { taxable: 0, tax: 0 };
      bucket.taxable += amounts.net;
      bucket.tax += amounts.tax;
      buckets.set(rate, bucket);
    }
  }

  const sub = roundMoney(subtotal, digits);
  const tax = roundMoney(taxAmount, digits);
  const vatBreakdown = [...buckets.entries()]
    .map(([rate, bucket]) => ({
      rate,
      taxable: roundMoney(bucket.taxable, digits),
      tax: roundMoney(bucket.tax, digits),
    }))
    .filter((bucket) => bucket.taxable !== 0 || bucket.tax !== 0)
    .sort((a, b) => a.rate - b.rate);

  return {
    subtotal: sub,
    discountAmount: roundMoney(discountAmount, digits),
    taxAmount: tax,
    total: roundMoney(sub + tax, digits),
    vatBreakdown,
  };
}

export function localDateString(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function daysBetweenDates(start: string, end: string): number {
  const from = new Date(`${start}T00:00:00`).getTime();
  const to = new Date(`${end}T00:00:00`).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.max(0, Math.round((to - from) / 86400000));
}

export function dueDateFromTerms(issueDate: string, days: number): string {
  const parsed = new Date(`${issueDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return issueDate;
  const safeDays = Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0;
  parsed.setDate(parsed.getDate() + safeDays);
  return localDateString(parsed);
}

/**
 * Move a repeat date forward one interval.
 * Monthly dates keep `anchorDay` (usually the original issue day) and land on
 * that day, or the last day of the month when the month is shorter.
 * Without an anchor, 31 January would become 3 March via `setMonth`.
 */
export function addRepeatInterval(
  date: string,
  interval: RepeatInterval,
  anchorDay?: number
): string {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  if (interval === 'weekly') {
    parsed.setDate(parsed.getDate() + 7);
    return localDateString(parsed);
  }
  const wanted =
    typeof anchorDay === 'number' && anchorDay >= 1 && anchorDay <= 31
      ? Math.floor(anchorDay)
      : parsed.getDate();
  const monthIndex = parsed.getMonth() + 1;
  const year = parsed.getFullYear() + Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const lastDay = new Date(year, month + 1, 0).getDate();
  return localDateString(new Date(year, month, Math.min(wanted, lastDay)));
}

/** Dates that should be issued now, and the following date to store on the schedule. */
export function dueRepeatDates(
  rule: RepeatRule,
  today: string,
  max = 3,
  anchorDay?: number
): { dates: string[]; nextDate: string } {
  if (!rule.active || !rule.nextDate) return { dates: [], nextDate: rule.nextDate };
  const anchor =
    typeof anchorDay === 'number'
      ? anchorDay
      : Number(rule.nextDate.slice(8, 10)) || undefined;
  const dates: string[] = [];
  let cursor = rule.nextDate;
  const limit = Math.max(1, max);
  while (cursor <= today && dates.length < limit) {
    dates.push(cursor);
    cursor = addRepeatInterval(cursor, rule.interval, anchor);
  }
  return { dates, nextDate: cursor };
}

export const REPEAT_BATCH_LIMIT = 3;

export interface RepeatBatch {
  count: number;
  /** Calendar day this batch belongs to. A new day starts another batch. */
  day: string;
}

/**
 * A catch-up batch may draft up to REPEAT_BATCH_LIMIT occurrences.
 * The count resets when the day changes, so a later due date in the same
 * open session is not blocked by an earlier batch.
 */
export function repeatBatchDecision(
  batch: RepeatBatch | undefined,
  nextDate: string,
  today: string
): { allow: boolean; next: RepeatBatch } {
  const current: RepeatBatch =
    !batch || batch.day !== today ? { count: 0, day: today } : batch;
  if (nextDate > today || current.count >= REPEAT_BATCH_LIMIT) {
    return { allow: false, next: current.count >= REPEAT_BATCH_LIMIT ? current : { count: 0, day: today } };
  }
  return { allow: true, next: { count: current.count + 1, day: today } };
}

export function formatSeriesNumber(prefix: string, sequence: number): string {
  const safePrefix = (prefix || '').trim() || 'INV-';
  const value = Math.max(1, Math.floor(sequence) || 1);
  return `${safePrefix}${String(value).padStart(4, '0')}`;
}

export function nextFreeNumber(
  prefix: string,
  start: number,
  taken: string[]
): { number: string; next: number } {
  const used = new Set(taken.map((value) => value.trim().toLowerCase()));
  let sequence = Math.max(1, Math.floor(start) || 1);
  let formatted = formatSeriesNumber(prefix, sequence);
  while (used.has(formatted.toLowerCase()) && sequence < start + 10000) {
    sequence += 1;
    formatted = formatSeriesNumber(prefix, sequence);
  }
  return { number: formatted, next: sequence + 1 };
}

export function seriesAfterUse(prefix: string, start: number, usedNumber: string): number {
  const current = Math.max(1, Math.floor(start) || 1);
  const trimmed = usedNumber.trim();
  if (trimmed.toLowerCase() === formatSeriesNumber(prefix, current).toLowerCase()) {
    return current + 1;
  }
  const escaped = (prefix || 'INV-').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = trimmed.match(new RegExp(`^${escaped}(\\d+)$`, 'i'));
  if (match) {
    const used = parseInt(match[1], 10);
    if (used >= current) return used + 1;
  }
  return current;
}

export interface PaymentLinkFields {
  amount: number;
  currency: string;
  invoiceNumber: string;
  clientEmail?: string;
  clientName?: string;
}

/**
 * Fill an https payment-link template.
 * Every token value is URL-encoded. Amount uses the currency's fraction digits.
 * Returns null unless the amount is positive and the result is an https URL.
 */
export function buildPaymentLink(
  template: string | null | undefined,
  fields: PaymentLinkFields
): string | null {
  const raw = typeof template === 'string' ? template.trim() : '';
  if (!raw) return null;
  if (!Number.isFinite(fields.amount) || fields.amount <= 0) return null;

  const digits = minorUnits(fields.currency);
  const amount = roundMoney(fields.amount, digits);
  if (!(amount > 0)) return null;

  const invoice = (fields.invoiceNumber || '').trim();
  const currency = (fields.currency || '').trim();
  if (!invoice || !currency) return null;

  const values: Record<string, string> = {
    amount: amount.toFixed(digits),
    currency,
    invoice,
    email: (fields.clientEmail || '').trim(),
    client: (fields.clientName || '').trim(),
  };

  const replaced = raw.replace(
    /\{(amount|currency|invoice|email|client)\}/g,
    (_match, key: string) => encodeURIComponent(values[key] ?? '')
  );
  if (/\{[A-Za-z0-9_]+\}/.test(replaced)) return null;

  try {
    const parsed = new URL(replaced);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
  } catch {
    return null;
  }
  return replaced;
}

export const REMINDER_COOLDOWN_DAYS = 3;

/**
 * Used when the business has not saved an overdue reminder template.
 * Only tokens the existing draft mailer already replaces, so saving Settings
 * does not leave literal placeholders in that older flow.
 */
export const DEFAULT_REMINDER_TEMPLATE = [
  'Dear {clientName},',
  '',
  'This is a professional friendly reminder that Invoice {invoiceNumber} for the amount of {totalAmount} remains outstanding. It was due on {dueDate}.',
  '',
  'Best regards,',
  '{businessName}',
].join('\n');

export interface ReminderTemplateFields {
  template?: string | null;
  clientName: string;
  invoiceNumber: string;
  balance: number;
  currency: string;
  dueDate: string;
  daysOverdue: number;
  paymentLink?: string | null;
  businessName?: string;
}

/**
 * Fill the overdue reminder template.
 * {balance} and {totalAmount} are the outstanding balance.
 * A payment link is appended when the template does not already contain {paymentLink}.
 */
export function renderReminderTemplate(fields: ReminderTemplateFields): string {
  const digits = minorUnits(fields.currency);
  const amountText = roundMoney(fields.balance, digits).toFixed(digits);
  const balance = `${(fields.currency || '').trim()} ${amountText}`.trim();
  const days = Number.isFinite(fields.daysOverdue) ? Math.max(0, Math.floor(fields.daysOverdue)) : 0;
  const link = fields.paymentLink?.trim() || '';
  const values: Record<string, string> = {
    clientName: fields.clientName || '',
    invoiceNumber: fields.invoiceNumber || '',
    balance,
    totalAmount: balance,
    dueDate: fields.dueDate || '',
    daysOverdue: String(days),
    paymentLink: link,
    businessName: fields.businessName || '',
  };

  const source = fields.template?.trim() ? fields.template : DEFAULT_REMINDER_TEMPLATE;
  const text = source.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match
  );
  // Older templates omit the newer tokens. Append those facts so the reminder
  // still names the due date, how late it is, and where to pay.
  const extras: string[] = [];
  if (!source.includes('{dueDate}') && fields.dueDate) extras.push(`Due date: ${fields.dueDate}`);
  if (!source.includes('{daysOverdue}')) extras.push(`Days overdue: ${days}`);
  if (link && !source.includes('{paymentLink}')) extras.push(`Pay online: ${link}`);
  if (extras.length === 0) return text;
  return `${text.replace(/\s+$/, '')}\n\n${extras.join('\n')}`;
}

/** Whole days since an ISO timestamp. Null when the timestamp is missing or invalid. */
export function daysSinceTimestamp(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((now.getTime() - then) / 86400000));
}

/**
 * Money still owed, rounded to the currency's minor units.
 * A 3-digit currency such as BHD keeps the third digit.
 */
export function outstandingBalance(total: number, paid: number, currency: string): number {
  const owed = (Number.isFinite(total) ? total : 0) - (Number.isFinite(paid) ? paid : 0);
  return roundMoney(owed, minorUnits(currency));
}

/**
 * A sent or overdue invoice that is past due and still has a balance.
 * Drafts are excluded because they have not been issued.
 */
export function isOverdueBalance(input: {
  status: string;
  dueDate: string;
  balance: number;
  today: string;
}): boolean {
  const issued = input.status === 'sent' || input.status === 'overdue';
  return issued && input.balance > 0 && input.dueDate < input.today;
}

/** True when a reminder was recorded fewer than `days` whole days ago. */
export function reminderOnCooldown(
  lastReminderAt: string | null | undefined,
  now: Date,
  days = REMINDER_COOLDOWN_DAYS
): boolean {
  const age = daysSinceTimestamp(lastReminderAt, now);
  return age !== null && age < days;
}

export function reminderAgeLabel(
  lastReminderAt: string | null | undefined,
  now: Date
): string | null {
  const age = daysSinceTimestamp(lastReminderAt, now);
  if (age === null) return null;
  if (age === 0) return 'Reminded today';
  if (age === 1) return 'Reminded 1 day ago';
  return `Reminded ${age} days ago`;
}

/** Blank is allowed. Any other value must become an https payment link. */
export function paymentLinkTemplateError(template: string | null | undefined): string | null {
  const raw = typeof template === 'string' ? template.trim() : '';
  if (!raw) return null;
  const link = buildPaymentLink(raw, {
    amount: 1,
    currency: 'USD',
    invoiceNumber: 'INV-1',
    clientEmail: 'client@example.com',
    clientName: 'Client',
  });
  if (link) return null;
  return 'Online payment link must be an https URL.';
}

export function buildShareSummary(input: {
  kind: 'Invoice' | 'Quotation' | 'Receipt';
  number: string;
  businessName: string;
  clientName: string;
  currency: string;
  total: number;
  dateLabel: string;
  dateValue: string;
  paymentInstructions?: string;
  paymentLink?: string | null;
}): string {
  const lines = [
    `${input.businessName} — ${input.kind} ${input.number}`,
    `For: ${input.clientName}`,
    `${input.dateLabel}: ${input.dateValue}`,
    `Amount: ${input.currency} ${roundMoney(input.total).toFixed(2)}`,
  ];
  const instructions = input.paymentInstructions?.trim();
  if (instructions) lines.push('', 'How to pay:', instructions);
  const link = input.paymentLink?.trim();
  if (link) lines.push('', `Pay online: ${link}`);
  lines.push('', 'Sent from ZimInvoice.');
  return lines.join('\n');
}

export function buildReceiptText(input: {
  businessName: string;
  invoiceNumber: string;
  clientName: string;
  currency: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  reference?: string;
  invoiceTotal: number;
  paidToDate: number;
}): string {
  const balance = roundMoney(input.invoiceTotal - input.paidToDate);
  return [
    `${input.businessName} — Payment receipt`,
    `Invoice: ${input.invoiceNumber}`,
    `From: ${input.clientName}`,
    `Date: ${input.paymentDate}`,
    `Method: ${input.paymentMethod}`,
    input.reference?.trim() ? `Reference: ${input.reference.trim()}` : '',
    `Received: ${input.currency} ${roundMoney(input.amount).toFixed(2)}`,
    `Paid to date: ${input.currency} ${roundMoney(input.paidToDate).toFixed(2)}`,
    `Balance: ${input.currency} ${balance.toFixed(2)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validateClientFields(input: { name: string; email: string }): string | null {
  const name = input.name.trim();
  const email = input.email.trim();
  if (!name) return 'Contact name is required.';
  if (name.length > 100) return 'Contact name must be 100 characters or fewer.';
  if (!isValidEmail(email)) return 'Enter a valid email address (name@example.com).';
  if (email.length > 100) return 'Email must be 100 characters or fewer.';
  return null;
}

export function validateInventoryFields(input: {
  name: string;
  price: number;
  quantity: number;
  taxRate: number;
  minStockLevel: number;
}): string | null {
  if (!input.name.trim()) return 'Item name is required.';
  if (!Number.isFinite(input.price) || input.price < 0) return 'Price must be zero or greater.';
  if (!Number.isFinite(input.quantity) || input.quantity < 0) {
    return 'Quantity cannot be negative.';
  }
  if (!Number.isFinite(input.minStockLevel) || input.minStockLevel < 0) {
    return 'Minimum stock cannot be negative.';
  }
  if (!Number.isFinite(input.taxRate) || input.taxRate < 0 || input.taxRate > 100) {
    return 'Tax rate must be between 0 and 100.';
  }
  return null;
}

export function validateDocumentDraft<T extends LineDraft>(input: {
  clientId: string;
  number: string;
  numberLabel: string;
  issueDate: string;
  endDate: string;
  endLabel: string;
  items: T[];
}): { error: string | null; items: T[] } {
  const number = input.number.trim();
  if (!number) return { error: `${input.numberLabel} is required.`, items: [] };
  if (number.length > 50) {
    return { error: `${input.numberLabel} must be 50 characters or fewer.`, items: [] };
  }
  if (!input.clientId) return { error: 'Please pick a client.', items: [] };
  if (!input.issueDate) return { error: 'Issue date is required.', items: [] };
  if (!input.endDate) return { error: `${input.endLabel} is required.`, items: [] };
  if (input.endDate < input.issueDate) {
    return {
      error: `${input.endLabel} cannot be before the issue date.`,
      items: [],
    };
  }

  const items: T[] = input.items.filter(
    (item) =>
      item.description.trim() &&
      Number.isFinite(item.quantity) &&
      item.quantity !== 0 &&
      Number.isFinite(item.price) &&
      item.price >= 0
  );
  if (items.length === 0) {
    return {
      error:
        'Add at least one line with a description, a quantity other than zero, and a price of zero or more. Use a negative quantity for a credit.',
      items: [],
    };
  }
  for (const item of items) {
    if (!Number.isFinite(item.taxRate) || item.taxRate < 0 || item.taxRate > 100) {
      return { error: 'Each line tax rate must be between 0 and 100.', items: [] };
    }
    if (
      item.discountPercent != null &&
      (!Number.isFinite(item.discountPercent) || item.discountPercent < 0 || item.discountPercent > 100)
    ) {
      return { error: 'Each line discount must be between 0 and 100.', items: [] };
    }
  }
  return { error: null, items };
}

export function validateBusinessSettings(input: {
  businessName: string;
  businessEmail: string;
  defaultTaxRate: number;
  brandColor: string;
}): string | null {
  const name = input.businessName.trim();
  if (!name) return 'Business name is required.';
  if (name.length > 150) return 'Business name must be 150 characters or fewer.';
  if (!isValidEmail(input.businessEmail)) return 'Enter a valid business email.';
  if (
    !Number.isFinite(input.defaultTaxRate) ||
    input.defaultTaxRate < 0 ||
    input.defaultTaxRate > 100
  ) {
    return 'Default tax rate must be between 0 and 100.';
  }
  const color = input.brandColor.trim();
  if (color && !/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color)) {
    return 'Brand color must be a hex code like #2563EB.';
  }
  return null;
}

export function sumPaymentsForInvoice(
  payments: { invoiceId: string; amount: number; id?: string }[],
  invoiceId: string,
  excludeId?: string
): number {
  const total = payments
    .filter((payment) => payment.invoiceId === invoiceId && payment.id !== excludeId)
    .reduce((sum, payment) => sum + (Number.isFinite(payment.amount) ? payment.amount : 0), 0);
  return roundMoney(total);
}

export function validatePaymentAmount(amount: number, remaining: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter an amount greater than zero.';
  if (roundMoney(amount) - roundMoney(remaining) > 0.009) {
    return `Amount exceeds the remaining balance of ${roundMoney(remaining).toFixed(2)}.`;
  }
  return null;
}

/** Recording money never reopens a manually marked-paid invoice unless it is fully settled. */
export function statusAfterRecordingPayment(
  current: InvoiceStatus,
  total: number,
  paidAfter: number
): InvoiceStatus {
  const settled = total > 0 && roundMoney(paidAfter) + 0.001 >= roundMoney(total);
  if (settled) return 'paid';
  return current;
}

/**
 * Deleting a payment keeps "paid" only while the remaining receipts still cover the total.
 * Otherwise a previously paid invoice returns to overdue or sent.
 */
export function statusAfterRemovingPayment(
  current: InvoiceStatus,
  total: number,
  dueDate: string,
  paidRemaining: number,
  today: string
): InvoiceStatus {
  const settled = total > 0 && roundMoney(paidRemaining) + 0.001 >= roundMoney(total);
  if (settled) return 'paid';
  if (current === 'paid') return dueDate < today ? 'overdue' : 'sent';
  return current;
}

/**
 * Reconcile inventory stock for an invoice create, edit, or delete in one pass.
 * Positive net deltas deduct stock (clamped at zero); negative deltas restore stock.
 * Services are unlimited and left unchanged. Same-SKU lines accumulate.
 */
export function applyStockDeltaForInvoice<T extends StockRow>(
  inventory: T[],
  previousLines: { sku?: string; quantity: number }[],
  nextLines: { sku?: string; quantity: number }[],
  updatedAt: string
): T[] {
  const deltas = new Map<string, number>();
  for (const line of nextLines) {
    const sku = line.sku?.trim();
    if (!sku || !Number.isFinite(line.quantity) || line.quantity === 0) continue;
    deltas.set(sku, (deltas.get(sku) || 0) + line.quantity);
  }
  for (const line of previousLines) {
    const sku = line.sku?.trim();
    if (!sku || !Number.isFinite(line.quantity) || line.quantity === 0) continue;
    deltas.set(sku, (deltas.get(sku) || 0) - line.quantity);
  }
  if (deltas.size === 0) return inventory;

  let changed = false;
  const next = inventory.map((item) => {
    if (item.type === 'service') return item;
    const delta = deltas.get(item.sku);
    if (!delta) return item;
    const updatedQty = Math.max(0, item.quantity - delta);
    if (updatedQty === item.quantity) return item;
    changed = true;
    return {
      ...item,
      quantity: updatedQty,
      updatedAt,
    };
  });
  return changed ? next : inventory;
}

/**
 * Apply every stock deduction for a new invoice in one pass.
 * Services are unlimited and are left unchanged. Same-SKU lines accumulate.
 */
export function applyStockForNewInvoice<T extends StockRow>(
  inventory: T[],
  lines: { sku?: string; quantity: number }[],
  updatedAt: string
): T[] {
  return applyStockDeltaForInvoice(inventory, [], lines, updatedAt);
}
