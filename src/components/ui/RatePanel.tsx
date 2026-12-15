import React, { useState } from 'react';
import { useBusiness } from '../../context/BusinessContext';
import { currencyInfo } from '../../utils/currencies';
import { rateSourceLabel } from '../../utils/rates';
import { CurrencyPicker } from './CurrencyPicker';

export const RateHint: React.FC<{ code: string }> = ({ code }) => {
  const { quoteRate } = useBusiness();
  const upper = (code || 'USD').toUpperCase();
  if (upper === 'USD') return null;
  const quote = quoteRate(upper);
  if (!quote) {
    return (
      <p className="text-[10px] text-amber-700 mt-1">
        No rate for {upper}. Add a manual rate in Settings if you need to convert it.
      </p>
    );
  }
  return (
    <p className="text-[10px] text-slate-500 mt-1">
      1 USD = {quote.rate} {upper}. {rateSourceLabel(quote.source)}
      {quote.date ? ` · ${quote.date}` : ''}.
    </p>
  );
};

const PINNED = ['ZWG', 'ZAR', 'EUR', 'GBP'];

export const RatePanel: React.FC = () => {
  const { settings, saveSettings, rateBook, rateStatus, refreshRates, quoteRate } = useBusiness();
  const [extraCode, setExtraCode] = useState('ZWG');
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const codes = Array.from(
    new Set([
      ...PINNED,
      settings.defaultCurrency?.toUpperCase() || 'USD',
      ...Object.keys(settings.manualRates || {}),
      extraCode.toUpperCase(),
    ])
  ).filter((code) => code && code !== 'USD');

  const saveManual = async (code: string, raw: string) => {
    const next = { ...(settings.manualRates || {}) };
    const trimmed = raw.trim();
    if (!trimmed) {
      delete next[code];
    } else {
      const value = Number(trimmed);
      if (!Number.isFinite(value) || value <= 0) return;
      next[code] = value;
    }
    await saveSettings({ ...settings, manualRates: next });
  };

  return (
    <div className="border-t border-slate-100 pt-5 flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <span className="text-xs font-bold text-slate-800 uppercase tracking-widest font-mono">
            Exchange rates
          </span>
          <p className="text-[11px] text-slate-500 mt-1 max-w-xl leading-relaxed">
            Amounts stay in the currency you pick. These rates are only for conversion.
            Frankfurter publishes reference rates with no API key. They are not the street
            price. Type a manual rate, in units per 1 USD, when you want your own figure.
            Zimbabwe Gold is ZWG.
          </p>
          <p className="text-[11px] text-slate-600 mt-2">
            Source:{' '}
            <strong>
              {rateStatus === 'loading'
                ? 'Refreshing Frankfurter…'
                : rateStatus === 'offline' && rateBook.source === 'static'
                  ? 'Built-in estimate (offline)'
                  : rateStatus === 'offline'
                    ? 'Saved Frankfurter rate (offline)'
                    : rateSourceLabel(rateBook.source)}
            </strong>
            {rateBook.asOf ? ` · newest quote ${rateBook.asOf}` : ''}
          </p>
        </div>
        <button type="button" onClick={() => void refreshRates()} className="btn-secondary shrink-0">
          Refresh rates
        </button>
      </div>

      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-3 py-2">Currency</th>
              <th className="px-3 py-2">Feed</th>
              <th className="px-3 py-2">Using</th>
              <th className="px-3 py-2">Manual per 1 USD</th>
            </tr>
          </thead>
          <tbody>
            {codes.map((code) => {
              const info = currencyInfo(code);
              const quote = quoteRate(code);
              const draft = drafts[code] ?? (settings.manualRates?.[code]?.toString() || '');
              return (
                <tr key={code} className="border-t border-slate-100">
                  <td className="px-3 py-2">
                    <span className="font-mono font-bold">{info.code}</span>
                    <span className="text-slate-500"> {info.name}</span>
                    {info.legacy && <span className="ml-1 text-amber-700 font-bold">Legacy</span>}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-600">
                    {rateBook.rates[code]
                      ? `${rateBook.rates[code]} · ${rateBook.dates[code] || rateBook.asOf}`
                      : 'No feed rate'}
                  </td>
                  <td className="px-3 py-2">
                    {quote ? (
                      <>
                        <span className="font-mono">{quote.rate}</span>
                        <span className="block text-[10px] text-slate-400">
                          {rateSourceLabel(quote.source)}
                          {quote.date ? ` · ${quote.date}` : ''}
                        </span>
                      </>
                    ) : (
                      <span className="text-amber-700">Enter a manual rate</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={draft}
                      inputMode="decimal"
                      placeholder="Optional"
                      onChange={(event) =>
                        setDrafts((current) => ({ ...current, [code]: event.target.value }))
                      }
                      onBlur={() => void saveManual(code, draft)}
                      className="w-28 border border-slate-200 rounded-lg px-2 py-1 font-mono"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="max-w-xs">
        <CurrencyPicker
          label="Add a currency to the rate table"
          value={extraCode}
          onChange={setExtraCode}
        />
      </div>
    </div>
  );
};
