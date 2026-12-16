import { describe, expect, it } from 'vitest';
import { agingBucket, countsTowardDebt, debtorsAging, outputVatForMonth } from './reports';

describe('debtors aging', () => {
  const today = '2026-12-15';

  it('puts a future due date in the current bucket', () => {
    expect(agingBucket('2026-12-20', today)).toEqual({ id: 'current', daysOverdue: 0 });
    expect(agingBucket('2026-12-15', today).id).toBe('current');
  });

  it('splits overdue balances into 30, 60, and 61 day buckets by currency', () => {
    const report = debtorsAging(
      [
        { id: 'a', number: 'INV-1', clientName: 'Ada', currency: 'usd', dueDate: '2026-12-01', balance: 10 },
        { id: 'b', number: 'INV-2', clientName: 'Bea', currency: 'USD', dueDate: '2026-10-01', balance: 20.005 },
        { id: 'c', number: 'INV-3', clientName: 'Cy', currency: 'ZWG', dueDate: '2026-09-01', balance: 5 },
        { id: 'd', number: 'INV-4', clientName: 'Dee', currency: 'USD', dueDate: '2026-12-30', balance: 7 },
        { id: 'e', number: 'INV-5', clientName: 'Eve', currency: 'USD', dueDate: '2026-12-01', balance: 0 },
      ],
      today
    );
    const usd = report.find((group) => group.currency === 'USD');
    const zwg = report.find((group) => group.currency === 'ZWG');
    expect(usd?.buckets.map((bucket) => bucket.total)).toEqual([7, 10, 0, 20.01]);
    expect(zwg?.buckets.find((bucket) => bucket.id === 'd61')?.total).toBe(5);
    expect(usd?.rows[0].daysOverdue).toBeGreaterThan(usd?.rows[1].daysOverdue || 0);
  });
});

describe('countsTowardDebt', () => {
  it('leaves out drafts and invoices marked paid without a payment row', () => {
    expect(countsTowardDebt('sent')).toBe(true);
    expect(countsTowardDebt('overdue')).toBe(true);
    expect(countsTowardDebt('draft')).toBe(false);
    expect(countsTowardDebt('paid')).toBe(false);
  });
});

describe('outputVatForMonth', () => {
  it('sums VAT on issued invoices in the month and skips drafts', () => {
    const lines = outputVatForMonth(
      [
        { issueDate: '2026-12-02', status: 'sent', currency: 'USD', taxAmount: 15 },
        { issueDate: '2026-12-20', status: 'paid', currency: 'usd', taxAmount: 1.5 },
        { issueDate: '2026-12-20', status: 'draft', currency: 'USD', taxAmount: 99 },
        { issueDate: '2026-11-20', status: 'sent', currency: 'USD', taxAmount: 40 },
        { issueDate: '2026-12-04', status: 'overdue', currency: 'ZWG', taxAmount: 8, vatEnabled: true },
        { issueDate: '2026-12-04', status: 'sent', currency: 'USD', taxAmount: 12, vatEnabled: false },
      ],
      '2026-12'
    );
    expect(lines).toEqual([
      { currency: 'USD', tax: 16.5, invoices: 2 },
      { currency: 'ZWG', tax: 8, invoices: 1 },
    ]);
  });
});
