import React, { useEffect, useState } from 'react';
import { useBusiness } from '../context/BusinessContext';
import { useNav } from '../context/NavContext';
import { CurrencyPicker } from './ui/CurrencyPicker';
import { useExpenses } from './useExpenses';
import { formatMoney } from '../utils/currencies';
import {
  EXPENSE_CATEGORIES,
  createExpense,
  validateExpense,
  writeExpenses,
  type Expense,
} from '../utils/expenses';
import { localDateString } from '../utils/billing';
import { Trash2 } from 'lucide-react';

export const ExpensesModule: React.FC = () => {
  const { user, settings } = useBusiness();
  const { intent, clearIntent } = useNav();
  const uid = user?.uid || 'local-user';
  const expenses = useExpenses(uid);
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(settings.defaultCurrency || 'USD');
  const [date, setDate] = useState(localDateString());
  const [error, setError] = useState('');

  const openForm = () => {
    setError('');
    setDescription('');
    setCategory(EXPENSE_CATEGORIES[0]);
    setAmount('');
    setCurrency(settings.defaultCurrency || 'USD');
    setDate(localDateString());
    setOpen(true);
  };

  useEffect(() => {
    if (intent !== 'new-expense') return;
    openForm();
    clearIntent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intent, clearIntent]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number(amount);
    const problem = validateExpense({
      description,
      amount: parsed,
      currency,
      date,
    });
    if (problem) {
      setError(problem);
      return;
    }
    const next = [
      createExpense({ description, category, amount: parsed, currency, date }),
      ...expenses,
    ];
    writeExpenses(uid, next);
    setOpen(false);
    setError('');
  };

  const remove = (expense: Expense) => {
    writeExpenses(
      uid,
      expenses.filter((row) => row.id !== expense.id)
    );
  };

  const rows = [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="flex flex-col gap-4 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="page-intro text-sm text-[#718096] max-w-xl m-0">
          Costs you record here are subtracted from income on the overview. They stay with this account.
        </p>
        <button type="button" className="btn-primary" onClick={() => (open ? setOpen(false) : openForm())}>
          {open ? 'Close' : '+ Record expense'}
        </button>
      </div>

      {open && (
        <form onSubmit={save} className="bg-white border border-[#e7edf1] rounded-[14px] p-5 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-[#718096] flex flex-col gap-1">
            Description
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="input-modern"
              placeholder="Fuel for deliveries"
            />
          </label>
          <label className="text-xs text-[#718096] flex flex-col gap-1">
            Category
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="input-modern"
            >
              {EXPENSE_CATEGORIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-[#718096] flex flex-col gap-1">
            Amount
            <input
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="input-modern tabular-nums"
            />
          </label>
          <div className="text-xs text-[#718096] flex flex-col gap-1">
            <CurrencyPicker label="Currency" value={currency} onChange={setCurrency} />
          </div>
          <label className="text-xs text-[#718096] flex flex-col gap-1">
            Date
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="input-modern" />
          </label>
          {error && <p className="sm:col-span-2 text-xs text-[#d95b5b] m-0">{error}</p>}
          <div>
            <button type="submit" className="btn-primary">
              Save expense
            </button>
          </div>
        </form>
      )}

      <section className="bg-white border border-[#e7edf1] rounded-[14px] p-5">
        {rows.length === 0 ? (
          <p className="text-sm text-[#98a6b0] text-center py-10 m-0">
            No expenses yet. Record fuel, rent, supplies, or any other cost and it will show on the overview.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse whitespace-nowrap">
              <thead>
                <tr>
                  {['Date', 'Description', 'Category', 'Amount', ''].map((heading) => (
                    <th
                      key={heading || 'actions'}
                      className="text-left text-[10px] uppercase tracking-[0.8px] text-[#93a1ac] font-bold px-2 py-3 border-b border-[#e7edf1]"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((expense) => (
                  <tr key={expense.id}>
                    <td className="text-[11px] px-2 py-3.5 border-b border-[#f0f3f5] text-[#10243a] font-bold tabular-nums">
                      {formatDate(expense.date)}
                    </td>
                    <td className="text-[11px] px-2 py-3.5 border-b border-[#f0f3f5] text-[#435567]">{expense.description}</td>
                    <td className="text-[11px] px-2 py-3.5 border-b border-[#f0f3f5] text-[#435567]">{expense.category}</td>
                    <td className="text-[11px] px-2 py-3.5 border-b border-[#f0f3f5] text-[#435567] tabular-nums">
                      {formatMoney(expense.amount, expense.currency)}
                    </td>
                    <td className="text-[11px] px-2 py-3.5 border-b border-[#f0f3f5] text-right">
                      <button
                        type="button"
                        onClick={() => remove(expense)}
                        className="text-[#d95b5b] cursor-pointer bg-transparent border-0 p-1"
                        aria-label={`Delete ${expense.description}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
