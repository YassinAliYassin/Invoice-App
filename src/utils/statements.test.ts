import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildClientStatement } from './statements';
import type { Invoice, Payment } from '../types';

function makeInvoice(overrides: Partial<Invoice>): Invoice {
  return {
    id: 'inv-1',
    invoiceNumber: 'INV-0001',
    clientId: 'c1',
    clientName: 'Acme',
    clientEmail: 'a@example.com',
    issueDate: '2026-12-05',
    dueDate: '2026-12-19',
    items: [],
    subtotal: 100,
    taxAmount: 0,
    total: 100,
    currency: 'USD',
    status: 'sent',
    userId: 'u1',
    createdAt: '2026-12-05T00:00:00Z',
    updatedAt: '2026-12-05T00:00:00Z',
    ...overrides,
  };
}

function makePayment(overrides: Partial<Payment>): Payment {
  return {
    id: 'pay-1',
    invoiceId: 'inv-1',
    invoiceNumber: 'INV-0001',
    clientId: 'c1',
    amount: 40,
    paymentDate: '2026-12-08',
    paymentMethod: 'Bank Transfer',
    userId: 'u1',
    createdAt: '2026-12-08T00:00:00Z',
    ...overrides,
  };
}

describe('buildClientStatement', () => {
  it('excludes draft invoices and filters inclusively by ISO date strings', () => {
    const result = buildClientStatement({
      clientId: 'c1',
      invoices: [
        makeInvoice({ id: 'draft', invoiceNumber: 'INV-0000', status: 'draft', total: 500 }),
        makeInvoice({ id: 'in-range', issueDate: '2026-12-01', total: 100 }),
        makeInvoice({ id: 'too-old', issueDate: '2026-11-30', total: 200 }),
      ],
      payments: [
        makePayment({ id: 'p-in', invoiceId: 'in-range', paymentDate: '2026-12-31', amount: 25 }),
      ],
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      targetCurrency: 'USD',
      convert: (amount) => amount,
    });

    expect(result.invoices).toHaveLength(1);
    expect(result.totalBilled).toBe(100);
    expect(result.totalCredited).toBe(25);
    expect(result.balanceOutstanding).toBe(75);
    expect(result.ledger.map((row) => row.kind)).toEqual(['invoice', 'payment']);
  });

  it('converts mixed currencies for summary totals and preserves row currencies', () => {
    const result = buildClientStatement({
      clientId: 'c1',
      invoices: [
        makeInvoice({ id: 'usd', invoiceNumber: 'INV-0001', currency: 'USD', total: 100, issueDate: '2026-12-01' }),
        makeInvoice({ id: 'zar', invoiceNumber: 'INV-0002', currency: 'ZAR', total: 1850, issueDate: '2026-12-03' }),
        makeInvoice({ id: 'zwl', invoiceNumber: 'INV-0003', currency: 'ZWL', total: 999, issueDate: '2026-12-04' }),
      ],
      payments: [
        makePayment({ id: 'p-zar', invoiceId: 'zar', paymentDate: '2026-12-02', amount: 925 }),
      ],
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      targetCurrency: 'USD',
      convert: (amount, from, to) => {
        if (from === 'ZAR' && to === 'USD') return amount / 18.5;
        return null;
      },
    });

    expect(result.mixedCurrencies).toBe(true);
    expect(result.totalBilled).toBe(200);
    expect(result.totalCredited).toBe(50);
    expect(result.balanceOutstanding).toBe(150);
    expect(result.unconverted).toEqual(['ZWL']);
    expect(result.ledger.map((r) => `${r.date}:${r.kind}:${r.currency}`)).toEqual([
      '2026-12-01:invoice:USD',
      '2026-12-02:payment:ZAR',
      '2026-12-03:invoice:ZAR',
      '2026-12-04:invoice:ZWL',
    ]);
  });

  it('keeps payment currency when the invoice was issued before the selected range', () => {
    const invoices = [
      makeInvoice({
        id: 'zar-old',
        invoiceNumber: 'INV-0099',
        currency: 'ZAR',
        total: 1850,
        issueDate: '2026-11-15',
      }),
    ];
    const payments = [
      makePayment({
        id: 'p-old-zar',
        invoiceId: 'zar-old',
        invoiceNumber: 'INV-0099',
        paymentDate: '2026-12-08',
        amount: 925,
      }),
    ];
    const convert = (amount: number, from: string, to: string) => {
      if (from === 'ZAR' && to === 'USD') return amount / 18.5;
      return null;
    };

    const printable = buildClientStatement({
      clientId: 'c1',
      invoices,
      payments,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      targetCurrency: 'USD',
      convert,
    });

    expect(printable.invoices).toHaveLength(0);
    expect(printable.ledger).toEqual([
      expect.objectContaining({
        kind: 'payment',
        currency: 'ZAR',
        credit: 925,
      }),
    ]);
    expect(printable.totalCredited).toBe(50);
    expect(printable.mixedCurrencies).toBe(true);

    const missingLookup = buildClientStatement({
      clientId: 'c1',
      invoices: invoices.filter((inv) => inv.issueDate >= '2026-12-01'),
      payments,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      targetCurrency: 'USD',
      convert,
    });
    expect(missingLookup.ledger[0]?.currency).toBe('USD');
    expect(missingLookup.totalCredited).toBe(925);
  });

  it('passes the full invoice list into the printable statement template', () => {
    const source = readFileSync('src/components/StatementModule.tsx', 'utf8');
    expect(source).toContain('invoices,');
    expect(source).not.toContain('invoices: statement.invoices');
  });
});
