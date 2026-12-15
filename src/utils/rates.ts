/**
 * Exchange rates as units of each currency per 1 USD.
 * Live numbers come from Frankfurter (no API key, browser CORS).
 * A manual rate always wins. Offline use falls back to the last saved book,
 * then to a small built-in snapshot.
 */

import { currencyCatalog } from './currencies';

export const FRANKFURTER_RATES_URL = 'https://api.frankfurter.dev/v2/rates?base=usd';

/** Snapshot used only when the browser has never saved a feed. Not a street rate. */
export const STATIC_AS_OF = '2026-12-14';

export const STATIC_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  CAD: 1.37,
  AUD: 1.51,
  JPY: 157.8,
  INR: 83.5,
  AED: 3.67,
  ZAR: 18.25,
  NGN: 1500,
  KES: 129.5,
  GHS: 15.1,
  EGP: 47.8,
  MAD: 9.95,
  XOF: 605,
  // Frankfurter reference on STATIC_AS_OF. Replace with a manual rate for the street price.
  ZWG: 26.592,
};

export type RateOrigin = 'manual' | 'frankfurter' | 'cache' | 'static';

export interface RateBook {
  rates: Record<string, number>;
  dates: Record<string, string>;
  source: Exclude<RateOrigin, 'manual'>;
  asOf: string;
  fetchedAt: string;
}

export interface RateQuote {
  code: string;
  /** Units of this currency per 1 USD. */
  rate: number;
  source: RateOrigin;
  /** Quote date from the feed, or the static snapshot date. Null for a manual rate. */
  date: string | null;
}

const CACHE_KEY = 'invoicestack_rate_book';

export function staticRateBook(now = new Date()): RateBook {
  return {
    rates: { ...STATIC_RATES, USD: 1 },
    dates: Object.fromEntries(Object.keys(STATIC_RATES).map((code) => [code, STATIC_AS_OF])),
    source: 'static',
    asOf: STATIC_AS_OF,
    fetchedAt: now.toISOString(),
  };
}

export function parseFrankfurterRates(
  payload: unknown,
  knownCodes?: Set<string>
): { rates: Record<string, number>; dates: Record<string, string>; asOf: string } {
  if (!Array.isArray(payload)) {
    throw new Error('Frankfurter did not return a rate list.');
  }
  const rates: Record<string, number> = { USD: 1 };
  const dates: Record<string, string> = {};
  let asOf = '';
  for (const row of payload) {
    if (!row || typeof row !== 'object') continue;
    const record = row as { quote?: unknown; rate?: unknown; date?: unknown; base?: unknown };
    if (String(record.base || 'USD').toUpperCase() !== 'USD') continue;
    const code = String(record.quote || '').toUpperCase();
    const rate = Number(record.rate);
    if (!/^[A-Z]{3}$/.test(code) || !Number.isFinite(rate) || rate <= 0) continue;
    if (knownCodes && !knownCodes.has(code)) continue;
    rates[code] = rate;
    if (typeof record.date === 'string' && record.date) {
      dates[code] = record.date;
      if (record.date > asOf) asOf = record.date;
    }
  }
  if (Object.keys(rates).length < 2) {
    throw new Error('Frankfurter returned no usable currency rates.');
  }
  return { rates, dates, asOf: asOf || new Date().toISOString().slice(0, 10) };
}

export function bookFromFrankfurter(payload: unknown, now = new Date()): RateBook {
  const known = new Set(currencyCatalog().map((item) => item.code));
  const parsed = parseFrankfurterRates(payload, known);
  return {
    rates: parsed.rates,
    dates: parsed.dates,
    source: 'frankfurter',
    asOf: parsed.asOf,
    fetchedAt: now.toISOString(),
  };
}

export function loadCachedRateBook(): RateBook | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RateBook;
    if (!parsed?.rates || typeof parsed.rates !== 'object') return null;
    const source = parsed.source === 'static' || parsed.source === 'frankfurter' ? parsed.source : 'cache';
    return { ...parsed, source, rates: { ...parsed.rates, USD: 1 } };
  } catch {
    return null;
  }
}

export function saveCachedRateBook(book: RateBook) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(book));
  } catch {
    /* storage full or blocked */
  }
}

export function cacheIsFresh(book: RateBook | null, now = Date.now(), maxAgeMs = 12 * 60 * 60 * 1000): boolean {
  if (!book?.fetchedAt) return false;
  const fetched = Date.parse(book.fetchedAt);
  if (!Number.isFinite(fetched)) return false;
  return now - fetched < maxAgeMs && (book.source === 'frankfurter' || book.source === 'cache');
}

export async function fetchFrankfurterBook(fetchImpl: typeof fetch = fetch): Promise<RateBook> {
  const response = await fetchImpl(FRANKFURTER_RATES_URL);
  if (!response.ok) throw new Error(`Frankfurter responded ${response.status}`);
  return bookFromFrankfurter(await response.json());
}

export function normalizeManualRates(
  manual: Record<string, number> | null | undefined
): Record<string, number> {
  const clean: Record<string, number> = {};
  if (!manual) return clean;
  for (const [code, value] of Object.entries(manual)) {
    const upper = code.toUpperCase();
    const rate = Number(value);
    if (upper === 'USD') continue;
    if (/^[A-Z]{3}$/.test(upper) && Number.isFinite(rate) && rate > 0) clean[upper] = rate;
  }
  return clean;
}

export function quoteRate(
  code: string,
  book: RateBook,
  manual?: Record<string, number> | null
): RateQuote | null {
  const upper = (code || 'USD').toUpperCase();
  if (upper === 'USD') return { code: 'USD', rate: 1, source: book.source, date: null };
  const overrides = normalizeManualRates(manual);
  if (overrides[upper]) {
    return { code: upper, rate: overrides[upper], source: 'manual', date: null };
  }
  const rate = book.rates[upper];
  if (!Number.isFinite(rate) || rate <= 0) return null;
  return {
    code: upper,
    rate,
    source: book.source,
    date: book.dates[upper] || book.asOf || null,
  };
}

/** Convert using units-per-USD. Returns null when either side has no rate. */
export function convertAmount(
  amount: number,
  from: string,
  to: string,
  book: RateBook,
  manual?: Record<string, number> | null
): number | null {
  if (!Number.isFinite(amount)) return null;
  if (from.toUpperCase() === to.toUpperCase()) return amount;
  const fromQuote = quoteRate(from, book, manual);
  const toQuote = quoteRate(to, book, manual);
  if (!fromQuote || !toQuote) return null;
  return (amount / fromQuote.rate) * toQuote.rate;
}

export function rateSourceLabel(source: RateOrigin): string {
  switch (source) {
    case 'manual':
      return 'Manual rate';
    case 'frankfurter':
      return 'Frankfurter reference rate';
    case 'cache':
      return 'Saved Frankfurter rate (offline)';
    case 'static':
      return 'Built-in estimate';
  }
}
