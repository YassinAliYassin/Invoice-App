import { describe, expect, it } from 'vitest';
import { currencyInfo, formatMoney, minorUnits, searchCurrencies } from './currencies';
import {
  bookFromFrankfurter,
  convertAmount,
  parseFrankfurterRates,
  quoteRate,
  staticRateBook,
} from './rates';
import { computeDocumentTotals, roundMoney } from './billing';

describe('currency catalog', () => {
  it('offers Zimbabwe Gold and keeps the old dollar as legacy', () => {
    const zig = currencyInfo('zwg');
    expect(zig.code).toBe('ZWG');
    expect(zig.name).toMatch(/Zimbabwe Gold/i);
    expect(zig.symbol).toBe('ZiG');
    expect(zig.digits).toBe(2);
    expect(zig.legacy).toBe(false);

    const legacy = currencyInfo('ZWL');
    expect(legacy.legacy).toBe(true);
    expect(legacy.name).toMatch(/legacy/i);

    const usd = currencyInfo('usd');
    expect(usd.suggested).toBe(true);
    expect(usd.note).toMatch(/Zimbabwe/i);
  });

  it('searches by name, code, and ZiG', () => {
    const byName = searchCurrencies('gold');
    expect(byName.matches.some((item) => item.code === 'ZWG')).toBe(true);
    const byAlias = searchCurrencies('zig');
    expect(byAlias.matches.map((item) => item.code)).toContain('ZWG');
    const empty = searchCurrencies('');
    expect(empty.suggested.map((item) => item.code)).toEqual(['USD', 'ZWG', 'ZAR']);
  });

  it('uses each currency’s minor units', () => {
    expect(minorUnits('JPY')).toBe(0);
    expect(minorUnits('BHD')).toBe(3);
    expect(minorUnits('ZWG')).toBe(2);
    expect(roundMoney(100.6, 0)).toBe(101);
    expect(roundMoney(1.2344, 3)).toBe(1.234);
    const yen = computeDocumentTotals(
      [{ description: 'Work', quantity: 2, price: 100.4, taxRate: 0 }],
      { fractionDigits: 0 }
    );
    expect(yen.total).toBe(201);
    expect(formatMoney(10, 'JPY')).toMatch(/10/);
  });
});

describe('exchange rates', () => {
  const payload = [
    { date: '2026-12-15', base: 'USD', quote: 'ZAR', rate: 17.1 },
    { date: '2026-12-14', base: 'USD', quote: 'ZWG', rate: 26.592 },
    { date: '2026-12-14', base: 'USD', quote: 'AAVE', rate: 0.01 },
    { date: '2026-12-14', base: 'EUR', quote: 'ZWG', rate: 99 },
    { quote: 'NOPE', rate: 1 },
  ];

  it('keeps ISO quotes and drops crypto and other bases', () => {
    const parsed = parseFrankfurterRates(payload, new Set(['USD', 'ZAR', 'ZWG', 'EUR']));
    expect(parsed.rates.ZWG).toBe(26.592);
    expect(parsed.rates.ZAR).toBe(17.1);
    expect(parsed.rates.AAVE).toBeUndefined();
    expect(parsed.dates.ZWG).toBe('2026-12-14');
    expect(parsed.asOf).toBe('2026-12-15');
    const book = bookFromFrankfurter(payload);
    expect(book.source).toBe('frankfurter');
    expect(book.rates.AAVE).toBeUndefined();
  });

  it('lets a manual rate override the feed, including ZiG', () => {
    const book = bookFromFrankfurter(payload);
    expect(quoteRate('ZWG', book, { ZWG: 40 })?.source).toBe('manual');
    expect(quoteRate('ZWG', book, { ZWG: 40 })?.rate).toBe(40);
    expect(quoteRate('ZWG', book, null)?.source).toBe('frankfurter');
    expect(quoteRate('ZWL', book, null)).toBeNull();
    const converted = convertAmount(100, 'USD', 'ZWG', book, { ZWG: 40 });
    expect(converted).toBe(4000);
    expect(convertAmount(26.592, 'ZWG', 'USD', book, null)).toBeCloseTo(1, 5);
    expect(convertAmount(10, 'USD', 'ZWL', book, null)).toBeNull();
  });

  it('falls back to the built-in snapshot when there is no feed', () => {
    const book = staticRateBook();
    expect(book.source).toBe('static');
    expect(quoteRate('ZWG', book, null)?.source).toBe('static');
    expect(quoteRate('ZWG', book, null)?.date).toBe('2026-12-14');
    expect(quoteRate('ZWL', book, null)).toBeNull();
  });
});
