import { describe, expect, it } from 'vitest';
import { estimatePayroll, payeMonthlyUsd } from './payroll';

describe('payeMonthlyUsd', () => {
  it('charges nothing on the first 100 dollars', () => {
    expect(payeMonthlyUsd(100)).toBe(0);
    expect(payeMonthlyUsd(0)).toBe(0);
    expect(payeMonthlyUsd(-20)).toBe(0);
  });

  it('applies the bands on the slice above each threshold', () => {
    // 100 at 0%, 200 at 20%, 200 at 25%
    expect(payeMonthlyUsd(500)).toBe(90);
    // 100*0 + 200*0.2 + 700*0.25
    expect(payeMonthlyUsd(1000)).toBe(215);
  });
});

describe('estimatePayroll', () => {
  it('adds a 3% AIDS levy on PAYE and 4.5% NSSA up to 700', () => {
    const row = estimatePayroll({ gross: 500, currency: 'USD' });
    expect(row.paye).toBe(90);
    expect(row.aidsLevy).toBe(2.7);
    expect(row.nssa).toBe(22.5);
    expect(row.net).toBe(384.8);
    expect(row.planningOnly).toBe(true);
  });

  it('caps NSSA at 700 dollars of earnings', () => {
    const row = estimatePayroll({ gross: 2000, currency: 'usd' });
    expect(row.nssa).toBe(31.5);
    expect(row.paye).toBeGreaterThan(215);
  });

  it('converts a ZiG salary with units of ZiG per 1 USD', () => {
    const row = estimatePayroll({ gross: 13296, currency: 'ZWG', zigPerUsd: 26.592 });
    expect(row.currency).toBe('ZWG');
    expect(row.usd.gross).toBe(500);
    expect(row.usd.paye).toBe(90);
    expect(row.paye).toBeCloseTo(90 * 26.592, 1);
    expect(row.net).toBeCloseTo(384.8 * 26.592, 1);
  });

  it('does not invent a ZiG conversion when the rate is missing', () => {
    const row = estimatePayroll({ gross: 1000, currency: 'ZWG' });
    expect(row.usd.gross).toBe(0);
    expect(row.paye).toBe(0);
    expect(row.net).toBe(0);
  });
});
