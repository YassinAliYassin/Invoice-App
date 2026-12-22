import React, { useEffect, useMemo, useState } from 'react';
import { useBusiness } from '../context/BusinessContext';
import { useNav } from '../context/NavContext';
import { CurrencyPicker } from './ui/CurrencyPicker';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { useExpenses } from './useExpenses';
import { formatMoney } from '../utils/currencies';
import { downloadCsv } from '../utils/export';
import {
  EXPENSE_CATEGORIES,
  createExpense,
  summarizeExpenses,
  validateExpense,
  writeExpenses,
  type Expense,
} from '../utils/expenses';
import { localDateString } from '../utils/billing';
import { Download, Pencil, Search, Trash2 } from 'lucide-react';

export const ExpensesModule: React.FC = () => {
  const { user, settings, convertCurrency } = useBusiness();
  const { intent, clearIntent } = useNav();
  const uid = user?.uid || 'local-user';
  const defaultCurrency = settings.defaultCurrency || 'USD';
  const expenses = useExpenses(uid);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [date, setDate] = useState(localDateString());
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [pendingDelete, setPendingDelete] = useState<Expense | null>(null);

  const openForm = () => {
    setError('');
    setEditingId(null);
    setDescription('');
    setCategory(EXPENSE_CATEGORIES[0]);
    setAmount('');
    setCurrency(defaultCurrency);
    setDate(localDateString());
    setOpen(true);
  };

  const openEdit = (expense: Expense) => {
    setError('');
    setEditingId(expense.id);
    setDescription(expense.description);
    setCategory(expense.category);
    setAmount(String(expense.amount));
    setCurrency(expense.currency);
    setDate(expense.date);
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

    if (editingId) {
      const next = expenses.map((row) =>
        row.id === editingId
          ? {
              ...row,
              description: description.trim(),
              category: category.trim() || 'Other',
              amount: parsed,
              currency: currency.trim().toUpperCase(),
              date,
            }
          : row
      );
      writeExpenses(uid, next);
    } else {
      const next = [
        createExpense({ description, category, amount: parsed, currency, date }),
        ...expenses,
      ];
      writeExpenses(uid, next);
    }

    setOpen(false);
    setEditingId(null);
    setError('');
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    writeExpenses(
      uid,
      expenses.filter((row) => row.id !== pendingDelete.id)
    );
    if (editingId === pendingDelete.id) {
      setOpen(false);
      setEditingId(null);
    }
    setPendingDelete(null);
  };

  const rows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return [...expenses]
      .filter((expense) => {
        if (filterCategory !== 'all' && expense.category !== filterCategory) return false;
        if (
          query &&
          !expense.description.toLowerCase().includes(query) &&
          !expense.category.toLowerCase().includes(query)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [expenses, searchQuery, filterCategory]);

  const summary = useMemo(
    () => summarizeExpenses(rows, defaultCurrency, convertCurrency),
    [rows, defaultCurrency, convertCurrency]
  );

  const exportCsv = () => {
    downloadCsv(
      `expenses-${localDateString()}.csv`,
      ['Date', 'Description', 'Category', 'Amount', 'Currency'],
      rows.map((expense) => [
        expense.date,
        expense.description,
        expense.category,
        expense.amount,
        expense.currency,
      ])
    );
  };

  return (
    <div className="flex flex-col gap-4 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="page-intro text-sm text-[#718096] max-w-xl m-0">
          Costs you record here are subtracted from income on the overview and in monthly Profit &amp; Loss reports.
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={exportCsv}
            disabled={rows.length === 0}
            className="min-h-10 px-3 py-2 rounded-[9px] border border-[#e7edf1] bg-white text-xs font-bold text-[#435567] hover:bg-[#f4f7f8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button type="button" className="btn-primary" onClick={() => (open ? setOpen(false) : openForm())}>
            {open ? 'Close' : '+ Record expense'}
          </button>
        </div>
      </div>

      {open && (
        <form onSubmit={save} className="bg-white border border-[#e7edf1] rounded-[14px] p-5 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2 flex items-center justify-between">
            <h3 className="m-0 text-sm font-bold text-[#10243a]">
              {editingId ? 'Edit expense' : 'Record expense'}
            </h3>
          </div>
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
          <div className="sm:col-span-2 flex items-center gap-2">
            <button type="submit" className="btn-primary">
              {editingId ? 'Save changes' : 'Save expense'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setEditingId(null);
                }}
                className="min-h-10 rounded-[9px] border border-[#e7edf1] bg-white px-4 text-xs font-bold text-[#435567] hover:bg-[#f4f7f8] cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {expenses.length > 0 && (
        <section className="bg-white border border-[#e7edf1] rounded-[14px] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#98a6b0] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search expenses…"
                aria-label="Search expenses"
                className="input-modern pl-9 w-full"
              />
            </div>
            <select
              value={filterCategory}
              onChange={(event) => setFilterCategory(event.target.value)}
              aria-label="Filter by category"
              className="input-modern"
            >
              <option value="all">All categories</option>
              {EXPENSE_CATEGORIES.map((item) => (
                <option key={item} value={item}>{item}</option>
              ))}
            </select>
            <div className="text-right ml-auto">
              <p className="m-0 text-[10px] uppercase tracking-wider text-[#93a1ac] font-bold">
                Total ({defaultCurrency})
              </p>
              <p className="m-0 text-base font-extrabold text-[#10243a] tabular-nums">
                {formatMoney(summary.total, defaultCurrency)}
              </p>
            </div>
          </div>

          {summary.byCategory.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {summary.byCategory.map((item) => (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => setFilterCategory((prev) => (prev === item.category ? 'all' : item.category))}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold border cursor-pointer tabular-nums ${
                    filterCategory === item.category
                      ? 'bg-[#e9f8f2] border-[#9bdcc5] text-[#0e805d]'
                      : 'bg-[#f4f7f8] border-[#e7edf1] text-[#435567] hover:border-[#9bdcc5]'
                  }`}
                >
                  {item.category}: {formatMoney(item.total, defaultCurrency)}
                </button>
              ))}
            </div>
          )}

          {summary.unconverted.length > 0 && (
            <p className="m-0 text-[11px] text-[#9a6a08]">
              {summary.unconverted.join(', ')} has no exchange rate, so those amounts are left out of the total.
            </p>
          )}
        </section>
      )}

      <section className="bg-white border border-[#e7edf1] rounded-[14px] p-5">
        {rows.length === 0 ? (
          <p className="text-sm text-[#98a6b0] text-center py-10 m-0">
            {expenses.length === 0
              ? 'No expenses yet. Record fuel, rent, supplies, or any other cost and it will show on the overview.'
              : 'No expenses match your search or category filter.'}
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
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(expense)}
                          className="text-[#718096] hover:text-[#10243a] cursor-pointer bg-transparent border-0 p-1"
                          aria-label={`Edit ${expense.description}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(expense)}
                          className="text-[#d95b5b] cursor-pointer bg-transparent border-0 p-1"
                          aria-label={`Delete ${expense.description}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete expense"
        message={`Delete "${pendingDelete?.description || ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};

function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
