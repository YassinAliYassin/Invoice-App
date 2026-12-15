/**
 * Currency catalog built from the runtime Intl data, plus Zimbabwe's codes.
 * ZWG is Zimbabwe Gold (ZiG). ZWL is the dollar it replaced and is kept only
 * so older invoices still open.
 */

export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
  /** Minor units. Yen is 0, dinars are often 3, ZiG is 2. */
  digits: number;
  legacy: boolean;
  suggested: boolean;
  note?: string;
}

const SUGGESTED = ['USD', 'ZWG', 'ZAR'] as const;

const OVERRIDES: Record<string, Partial<CurrencyInfo>> = {
  USD: {
    name: 'US Dollar',
    suggested: true,
    note: 'Widely used in Zimbabwe',
  },
  ZWG: {
    name: 'Zimbabwe Gold (ZiG)',
    symbol: 'ZiG',
    digits: 2,
    suggested: true,
    note: 'Current Zimbabwe currency, ISO code ZWG',
  },
  ZAR: {
    name: 'South African Rand',
    suggested: true,
  },
  ZWL: {
    name: 'Zimbabwe Dollar (legacy)',
    symbol: 'ZWL',
    digits: 2,
    legacy: true,
    note: 'Replaced by ZiG (ZWG) in 2024. Kept so old records still open.',
  },
};

let catalogCache: CurrencyInfo[] | null = null;

function intlCodes(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  if (typeof intl.supportedValuesOf !== 'function') return [];
  try {
    return intl.supportedValuesOf('currency');
  } catch {
    return [];
  }
}

function intlName(code: string): string | null {
  try {
    return new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) || null;
  } catch {
    return null;
  }
}

function intlSymbol(code: string): string | null {
  try {
    const parts = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(1);
    return parts.find((part) => part.type === 'currency')?.value || null;
  } catch {
    return null;
  }
}

function intlDigits(code: string): number | null {
  try {
    const digits = new Intl.NumberFormat('en', {
      style: 'currency',
      currency: code,
    }).resolvedOptions().maximumFractionDigits;
    return typeof digits === 'number' ? digits : null;
  } catch {
    return null;
  }
}

function buildInfo(code: string): CurrencyInfo {
  const upper = code.toUpperCase();
  const override = OVERRIDES[upper];
  const name = override?.name || intlName(upper) || upper;
  const symbol = override?.symbol || intlSymbol(upper) || upper;
  const digits = override?.digits ?? intlDigits(upper) ?? 2;
  return {
    code: upper,
    name,
    symbol,
    digits,
    legacy: override?.legacy ?? false,
    suggested: override?.suggested ?? (SUGGESTED as readonly string[]).includes(upper),
    note: override?.note,
  };
}

export function currencyCatalog(): CurrencyInfo[] {
  if (catalogCache) return catalogCache;
  const codes = new Set(intlCodes().map((code) => code.toUpperCase()));
  codes.add('USD');
  codes.add('ZWG');
  codes.add('ZAR');
  codes.add('ZWL');
  catalogCache = [...codes].map(buildInfo).sort((a, b) => a.code.localeCompare(b.code));
  return catalogCache;
}

export function currencyInfo(code: string | null | undefined): CurrencyInfo {
  const upper = (code || 'USD').trim().toUpperCase() || 'USD';
  return currencyCatalog().find((item) => item.code === upper) || buildInfo(upper);
}

export function minorUnits(code: string | null | undefined): number {
  return currencyInfo(code).digits;
}

export function searchCurrencies(query: string): { suggested: CurrencyInfo[]; matches: CurrencyInfo[] } {
  const catalog = currencyCatalog();
  const needle = query.trim().toLowerCase();
  const suggested = SUGGESTED.map((code) => currencyInfo(code));
  if (!needle) {
    const rest = catalog.filter((item) => !(SUGGESTED as readonly string[]).includes(item.code));
    return { suggested, matches: rest };
  }
  const matches = catalog.filter((item) => {
    const haystack = `${item.code} ${item.name} ${item.symbol} ${item.note || ''}`.toLowerCase();
    return haystack.includes(needle);
  });
  return { suggested: [], matches };
}

export function formatMoney(amount: number, currency: string | null | undefined): string {
  const info = currencyInfo(currency);
  const factor = 10 ** info.digits;
  const rounded = Math.round(((Number.isFinite(amount) ? amount : 0) + Number.EPSILON) * factor) / factor;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: info.code,
      minimumFractionDigits: info.digits,
      maximumFractionDigits: info.digits,
    }).format(rounded);
  } catch {
    return `${info.symbol} ${rounded.toFixed(info.digits)}`;
  }
}
