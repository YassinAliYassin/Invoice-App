/**
 * Pure billing helpers shared by the UI, persistence, and tests.
 * Money is rounded to cents so line totals and payments stay consistent.
 */

export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue';

export interface LineDraft {
  description: string;
  quantity: number;
  price: number;
  taxRate: number;
  id?: string;
  sku?: string;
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

export function roundMoney(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function computeDocumentTotals(items: LineDraft[]): {
  subtotal: number;
  taxAmount: number;
  total: number;
} {
  let subtotal = 0;
  let taxAmount = 0;
  for (const item of items) {
    const line = item.quantity * item.price;
    subtotal += line;
    taxAmount += line * ((Number(item.taxRate) || 0) / 100);
  }
  const sub = roundMoney(subtotal);
  const tax = roundMoney(taxAmount);
  return { subtotal: sub, taxAmount: tax, total: roundMoney(sub + tax) };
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
      item.quantity > 0 &&
      Number.isFinite(item.price) &&
      item.price >= 0
  );
  if (items.length === 0) {
    return {
      error:
        'Add at least one line with a description, a quantity above zero, and a price of zero or more.',
      items: [],
    };
  }
  for (const item of items) {
    if (!Number.isFinite(item.taxRate) || item.taxRate < 0 || item.taxRate > 100) {
      return { error: 'Each line tax rate must be between 0 and 100.', items: [] };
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
 * Apply every stock deduction for a new invoice in one pass.
 * Services are unlimited and are left unchanged. Same-SKU lines accumulate.
 */
export function applyStockForNewInvoice<T extends StockRow>(
  inventory: T[],
  lines: { sku?: string; quantity: number }[],
  updatedAt: string
): T[] {
  const deductions = new Map<string, number>();
  for (const line of lines) {
    const sku = line.sku?.trim();
    if (!sku || !(line.quantity > 0)) continue;
    deductions.set(sku, (deductions.get(sku) || 0) + line.quantity);
  }
  if (deductions.size === 0) return inventory;

  return inventory.map((item) => {
    if (item.type === 'service') return item;
    const deduct = deductions.get(item.sku);
    if (!deduct) return item;
    return {
      ...item,
      quantity: Math.max(0, item.quantity - deduct),
      updatedAt,
    };
  });
}
