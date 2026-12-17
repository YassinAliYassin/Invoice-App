import { describe, expect, it } from 'vitest';
import {
  chartCoords,
  dashboardTotals,
  displayStatus,
  incomeSeries,
  percentChange,
  recentInvoices,
  seriesHasValue,
  smoothLine,
  type DashboardInvoice,
} from './dashboard';

const convert = (amount: number, from: string, to: string) => {
  if (from === to) return amount;
  if (from === 'ZWG' && to === 'USD') return amount / 26.592;
  if (from === 'USD' && to === 'ZWG') return amount * 26.592;
  return null;
};

function invoice(partial: Partial<DashboardInvoice> & Pick<DashboardInvoice, 'id'>): DashboardInvoice {
  return {
    invoiceNumber: partial.id,
    clientName: 'Client',
    issueDate: '2026-12-10',
    dueDate: '2026-12-24',
    total: 100,
    currency: 'USD',
    status: 'sent',
    ...partial,
  };
}

const now = new Date(2026, 11, 17);

describe('dashboard totals', () => {
  it('sums issued invoices in the month and compares with the previous month', () => {
    const totals = dashboardTotals(
      [
        invoice({ id: 'a', issueDate: '2026-12-02', total: 400, status: 'paid' }),
        invoice({ id: 'b', issueDate: '2026-12-11', total: 50, status: 'draft' }),
        invoice({ id: 'c', issueDate: '2026-11-20', total: 200, status: 'paid' }),
      ],
      [],
      [{ date: '2026-12-04', amount: 80, currency: 'USD' }],
      'month',
      now,
      'USD',
      convert
    );
    expect(totals.income).toBe(400);
    expect(totals.previousIncome).toBe(200);
    expect(totals.incomeChange).toBe(100);
    expect(totals.expenses).toBe(80);
    expect(totals.net).toBe(320);
  });

  it('converts ZiG into the business currency and leaves ZWL out when it has no rate', () => {
    const totals = dashboardTotals(
      [
        invoice({ id: 'zig', issueDate: '2026-12-03', total: 265.92, currency: 'ZWG', status: 'sent' }),
        invoice({ id: 'zwl', issueDate: '2026-12-04', total: 900, currency: 'ZWL', status: 'sent' }),
      ],
      [],
      [{ date: '2026-12-05', amount: 26.592, currency: 'ZWG' }],
      'month',
      now,
      'USD',
      convert
    );
    expect(totals.income).toBeCloseTo(10, 5);
    expect(totals.expenses).toBeCloseTo(1, 5);
    expect(totals.net).toBeCloseTo(9, 5);
    expect(totals.unconverted).toEqual(['ZWL']);
  });

  it('counts unpaid invoices in the period and ignores settled ones', () => {
    const totals = dashboardTotals(
      [
        invoice({ id: 'open', issueDate: '2026-12-01', total: 120, status: 'sent' }),
        invoice({ id: 'late', issueDate: '2026-12-02', total: 40, status: 'overdue' }),
        invoice({ id: 'settled', issueDate: '2026-12-03', total: 80, status: 'sent' }),
        invoice({ id: 'old', issueDate: '2026-10-01', total: 500, status: 'sent' }),
      ],
      [{ invoiceId: 'settled', amount: 80 }],
      [],
      'month',
      now,
      'USD',
      convert
    );
    expect(totals.outstanding).toBe(160);
    expect(totals.outstandingCount).toBe(2);
  });

  it('skips the comparison for all time', () => {
    const totals = dashboardTotals(
      [invoice({ id: 'a', total: 10, status: 'paid' })],
      [],
      [],
      'all',
      now,
      'USD',
      convert
    );
    expect(totals.incomeChange).toBeNull();
    expect(percentChange(0, 0)).toBeNull();
  });
});

describe('income series and recent invoices', () => {
  it('builds one point per day of the current month', () => {
    const series = incomeSeries(
      [invoice({ id: 'a', issueDate: '2026-12-17', total: 25, status: 'paid' })],
      'month',
      now,
      'USD',
      convert
    );
    expect(series).toHaveLength(31);
    expect(series[16]).toMatchObject({ income: 25 });
    expect(series[0].label).toBe('1 Dec');
    expect(seriesHasValue(series)).toBe(true);
    expect(seriesHasValue(incomeSeries([], 'month', now, 'USD', convert))).toBe(false);
  });

  it('lists the newest invoices in the period', () => {
    const rows = recentInvoices(
      [
        invoice({ id: 'old', invoiceNumber: 'INV-1', issueDate: '2026-11-01' }),
        invoice({ id: 'new', invoiceNumber: 'INV-3', issueDate: '2026-12-12' }),
        invoice({ id: 'mid', invoiceNumber: 'INV-2', issueDate: '2026-12-02' }),
      ],
      'month',
      now
    );
    expect(rows.map((row) => row.invoiceNumber)).toEqual(['INV-3', 'INV-2']);
  });

  it('draws a smooth line through chart coordinates', () => {
    const coords = chartCoords([0, 10, 4], 600, 160);
    expect(coords[1].y).toBeLessThan(coords[0].y);
    expect(smoothLine(coords)).toContain(' C ');
  });

  it('marks overdue invoices that are past the due date', () => {
    expect(displayStatus({ status: 'sent', dueDate: '2026-12-01' }, '2026-12-17')).toBe('overdue');
    expect(displayStatus({ status: 'sent', dueDate: '2026-12-30' }, '2026-12-17')).toBe('pending');
    expect(displayStatus({ status: 'paid', dueDate: '2026-12-01' }, '2026-12-17')).toBe('paid');
    expect(displayStatus({ status: 'draft', dueDate: '2026-12-01' }, '2026-12-17')).toBe('draft');
  });
});
