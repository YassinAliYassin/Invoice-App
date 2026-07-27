import { describe, expect, it } from 'vitest';
import {
  calculateTotals,
  invoiceBalance,
  nextDocumentNumber,
  paymentsForInvoice,
  resolveInvoiceStatus,
  roundMoney,
  todayIso,
} from './calc';
import { Invoice, Payment } from '../types';

const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  id: 'inv_1',
  invoiceNumber: 'INV-0001',
  clientId: 'c1',
  clientName: 'Acme',
  clientEmail: 'billing@acme.test',
  issueDate: '2026-01-01',
  dueDate: '2026-01-16',
  items: [],
  subtotal: 100,
  taxAmount: 0,
  total: 100,
  currency: 'USD',
  status: 'sent',
  userId: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

const payment = (over: Partial<Payment> = {}): Payment => ({
  id: 'pay_1',
  invoiceId: 'inv_1',
  clientId: 'c1',
  amount: 50,
  paymentDate: '2026-01-05',
  paymentMethod: 'Bank Transfer',
  userId: 'u1',
  createdAt: '2026-01-05T00:00:00.000Z',
  ...over,
});

describe('roundMoney', () => {
  it('keeps totals at cent precision', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(19.999)).toBe(20);
  });

  it('is defensive about junk input', () => {
    expect(roundMoney(Number.NaN)).toBe(0);
    expect(roundMoney(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('calculateTotals', () => {
  it('sums line items with per-line tax', () => {
    expect(
      calculateTotals([
        { quantity: 2, price: 10, taxRate: 10 },
        { quantity: 1, price: 5.5, taxRate: 0 },
      ])
    ).toEqual({ subtotal: 25.5, taxAmount: 2, total: 27.5 });
  });

  it('does not leak floating point drift into stored totals', () => {
    const { total } = calculateTotals([{ quantity: 3, price: 0.1, taxRate: 0 }]);
    expect(total).toBe(0.3);
  });

  it('treats missing or non-numeric fields as zero', () => {
    expect(
      calculateTotals([{ quantity: Number.NaN, price: 10, taxRate: 10 }])
    ).toEqual({ subtotal: 0, taxAmount: 0, total: 0 });
  });

  it('returns zeroes for an empty document', () => {
    expect(calculateTotals([])).toEqual({ subtotal: 0, taxAmount: 0, total: 0 });
  });
});

describe('nextDocumentNumber', () => {
  it('starts a fresh series at 0001', () => {
    expect(nextDocumentNumber('INV', [])).toBe('INV-0001');
  });

  it('continues from the highest existing number, not the count', () => {
    expect(nextDocumentNumber('INV', ['INV-0001', 'INV-0009', 'INV-0003'])).toBe(
      'INV-0010'
    );
  });

  it('ignores numbers from other series and legacy formats', () => {
    expect(nextDocumentNumber('INV', ['QT-0044', 'INV-88231', 'INV-0002'])).toBe(
      'INV-88232'
    );
  });
});

describe('payment reconciliation', () => {
  it('sums only the payments belonging to the invoice', () => {
    const payments = [
      payment({ id: 'p1', amount: 25 }),
      payment({ id: 'p2', amount: 25 }),
      payment({ id: 'p3', invoiceId: 'inv_2', amount: 900 }),
    ];
    expect(paymentsForInvoice(payments, 'inv_1')).toBe(50);
  });

  it('can exclude a payment being edited or deleted', () => {
    const payments = [payment({ id: 'p1', amount: 25 }), payment({ id: 'p2', amount: 25 })];
    expect(paymentsForInvoice(payments, 'inv_1', 'p2')).toBe(25);
  });

  it('never reports a negative balance on an overpaid invoice', () => {
    expect(invoiceBalance(invoice(), [payment({ amount: 150 })])).toBe(0);
  });
});

describe('resolveInvoiceStatus', () => {
  it('marks an invoice paid once payments cover the total', () => {
    expect(resolveInvoiceStatus(invoice(), 100, '2026-01-10')).toBe('paid');
  });

  it('keeps a partially paid invoice open', () => {
    expect(resolveInvoiceStatus(invoice(), 60, '2026-01-10')).toBe('sent');
  });

  it('reverts a paid invoice to overdue when a payment is removed after the due date', () => {
    expect(resolveInvoiceStatus(invoice({ status: 'paid' }), 0, '2026-02-01')).toBe(
      'overdue'
    );
  });

  it('reverts to sent when a payment is removed before the due date', () => {
    expect(resolveInvoiceStatus(invoice({ status: 'paid' }), 0, '2026-01-10')).toBe(
      'sent'
    );
  });

  it('leaves drafts alone until they are actually paid', () => {
    expect(resolveInvoiceStatus(invoice({ status: 'draft' }), 0, '2026-02-01')).toBe(
      'draft'
    );
  });

  it('does not mark a zero-total invoice paid', () => {
    expect(resolveInvoiceStatus(invoice({ total: 0 }), 0, '2026-01-10')).toBe('sent');
  });
});

describe('todayIso', () => {
  it('uses the local calendar date, not UTC', () => {
    // 23:30 local on the 15th is the 16th in UTC for negative offsets; the due
    // date pickers are local, so overdue checks must be local too.
    const local = new Date(2026, 0, 15, 23, 30, 0);
    expect(todayIso(local)).toBe('2026-01-15');
  });
});
