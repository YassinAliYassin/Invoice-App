/**
 * Planning-only Zimbabwe payroll estimate.
 * Illustrative monthly USD PAYE bands, 3% AIDS levy on that PAYE, and 4.5% NSSA
 * on earnings up to US$700. These are not a live ZIMRA table. Confirm the
 * current tables before paying anyone.
 */

import { roundMoney } from './billing';

/** Upper edge of each band in USD per month, and the rate on that slice. */
const PAYE_BANDS: { upTo: number; rate: number }[] = [
  { upTo: 100, rate: 0 },
  { upTo: 300, rate: 0.2 },
  { upTo: 1000, rate: 0.25 },
  { upTo: 2000, rate: 0.3 },
  { upTo: 3000, rate: 0.35 },
  { upTo: Number.POSITIVE_INFINITY, rate: 0.4 },
];

export const AIDS_LEVY_RATE = 0.03;
export const NSSA_RATE = 0.045;
export const NSSA_USD_CAP = 700;

export interface PayrollEstimate {
  currency: string;
  gross: number;
  paye: number;
  aidsLevy: number;
  nssa: number;
  net: number;
  /** USD figures before converting back to ZiG. */
  usd: {
    gross: number;
    paye: number;
    aidsLevy: number;
    nssa: number;
    net: number;
  };
  planningOnly: true;
}

export function payeMonthlyUsd(taxableUsd: number): number {
  const taxable = Number.isFinite(taxableUsd) ? Math.max(0, taxableUsd) : 0;
  let tax = 0;
  let previous = 0;
  for (const band of PAYE_BANDS) {
    const slice = Math.min(taxable, band.upTo) - previous;
    if (slice > 0) tax += slice * band.rate;
    previous = band.upTo;
    if (taxable <= band.upTo) break;
  }
  return roundMoney(tax);
}

function usdBreakdown(grossUsd: number) {
  const gross = roundMoney(Math.max(0, grossUsd));
  const paye = payeMonthlyUsd(gross);
  const aidsLevy = roundMoney(paye * AIDS_LEVY_RATE);
  const nssa = roundMoney(Math.min(gross, NSSA_USD_CAP) * NSSA_RATE);
  const net = roundMoney(gross - paye - aidsLevy - nssa);
  return { gross, paye, aidsLevy, nssa, net };
}

/**
 * Estimate one month of pay.
 * `zigPerUsd` is units of ZiG (ZWG) per 1 USD, the same convention as the rate book.
 * Non-USD salaries are treated as ZiG and converted with that rate.
 */
export function estimatePayroll(input: {
  gross: number;
  currency: string;
  zigPerUsd?: number;
}): PayrollEstimate {
  const currency = (input.currency || 'USD').trim().toUpperCase() || 'USD';
  const gross = roundMoney(Number.isFinite(input.gross) ? Math.max(0, input.gross) : 0);
  const zigPerUsd =
    typeof input.zigPerUsd === 'number' && input.zigPerUsd > 0 ? input.zigPerUsd : 0;
  const grossUsd = currency === 'USD' || currency === '' ? gross : zigPerUsd ? gross / zigPerUsd : 0;
  const usd = usdBreakdown(grossUsd);
  const toLocal = (amount: number) =>
    currency === 'USD' ? amount : roundMoney(amount * (zigPerUsd || 0));
  return {
    currency: currency === 'USD' ? 'USD' : 'ZWG',
    gross: currency === 'USD' ? usd.gross : toLocal(usd.gross),
    paye: toLocal(usd.paye),
    aidsLevy: toLocal(usd.aidsLevy),
    nssa: toLocal(usd.nssa),
    net: toLocal(usd.net),
    usd,
    planningOnly: true,
  };
}
