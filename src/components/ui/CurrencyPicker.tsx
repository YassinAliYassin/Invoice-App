import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { currencyInfo, searchCurrencies } from '../../utils/currencies';

interface CurrencyPickerProps {
  value: string;
  onChange: (code: string) => void;
  label?: string;
}

export const CurrencyPicker: React.FC<CurrencyPickerProps> = ({ value, onChange, label }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = currencyInfo(value);
  const results = useMemo(() => searchCurrencies(query), [query]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (code: string) => {
    onChange(code);
    setOpen(false);
    setQuery('');
  };

  return (
    <div ref={rootRef} className="relative">
      {label && (
        <span className="text-xs font-mono font-medium text-slate-500 uppercase">{label}</span>
      )}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((current) => !current)}
        className="mt-1 w-full border border-slate-200 bg-white hover:bg-slate-50 rounded-lg p-2 text-xs text-left outline-none focus:border-blue-500 cursor-pointer"
      >
        <span className="font-mono font-bold text-slate-800">{selected.code}</span>
        <span className="text-slate-600"> · {selected.symbol} · {selected.name}</span>
        {selected.legacy && (
          <span className="ml-2 text-[10px] font-bold uppercase text-amber-700">Legacy</span>
        )}
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[16rem] rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="p-2 border-b border-slate-100">
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, code, or ZiG"
              className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-blue-500"
              aria-label="Search currencies"
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1">
            {results.suggested.length > 0 && (
              <li className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Suggested
              </li>
            )}
            {results.suggested.map((item) => (
              <CurrencyOption key={`s-${item.code}`} item={item} selected={item.code === selected.code} onChoose={choose} />
            ))}
            <li className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {query.trim() ? 'Matches' : 'All currencies'}
            </li>
            {results.matches.length === 0 && (
              <li className="px-3 py-2 text-xs text-slate-500">No currency matches that search.</li>
            )}
            {results.matches.map((item) => (
              <CurrencyOption key={item.code} item={item} selected={item.code === selected.code} onChoose={choose} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

const CurrencyOption: React.FC<{
  item: ReturnType<typeof currencyInfo>;
  selected: boolean;
  onChoose: (code: string) => void;
}> = ({ item, selected, onChoose }) => (
  <li role="option" aria-selected={selected}>
    <button
      type="button"
      onClick={() => onChoose(item.code)}
      className={`w-full text-left px-3 py-1.5 text-xs hover:bg-blue-50 cursor-pointer ${
        selected ? 'bg-blue-50' : ''
      }`}
    >
      <span className="font-mono font-bold text-slate-800">{item.code}</span>
      <span className="text-slate-500"> {item.symbol}</span>
      <span className="text-slate-700"> · {item.name}</span>
      <span className="text-slate-400"> · {item.digits} dp</span>
      {item.legacy && <span className="ml-1 font-bold text-amber-700">Legacy</span>}
      {item.note && !item.legacy && <span className="block text-[10px] text-slate-400">{item.note}</span>}
      {item.legacy && item.note && <span className="block text-[10px] text-amber-700">{item.note}</span>}
    </button>
  </li>
);
