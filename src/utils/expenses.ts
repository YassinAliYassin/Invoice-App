/**
 * Business expenses recorded in this browser and included in account sync.
 * Payroll stays a separate estimate. These are everyday costs the dashboard nets off income.
 */

export interface Expense {
  id: string;
  description: string;
  category: string;
  amount: number;
  currency: string;
  date: string;
  createdAt: string;
}

export const EXPENSE_CATEGORIES = [
  'Supplies',
  'Transport',
  'Rent',
  'Utilities',
  'Payroll',
  'Other',
] as const;

const listeners = new Set<() => void>();
let cacheUid = '';
let cacheRaw = '';
let cacheList: Expense[] = [];

export function expenseStorageKey(uid: string): string {
  return `expenses_${uid || 'local-user'}`;
}

function isExpense(value: unknown): value is Expense {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Expense>;
  return (
    typeof row.id === 'string' &&
    typeof row.description === 'string' &&
    typeof row.category === 'string' &&
    typeof row.amount === 'number' &&
    Number.isFinite(row.amount) &&
    typeof row.currency === 'string' &&
    typeof row.date === 'string' &&
    typeof row.createdAt === 'string'
  );
}

function remember(uid: string, raw: string, list: Expense[]) {
  cacheUid = uid;
  cacheRaw = raw;
  cacheList = list;
}

export function readExpenses(uid: string): Expense[] {
  const key = expenseStorageKey(uid);
  let raw = '';
  try {
    raw = localStorage.getItem(key) || '';
  } catch {
    raw = '';
  }
  if (uid === cacheUid && raw === cacheRaw) return cacheList;
  let list: Expense[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      list = Array.isArray(parsed) ? parsed.filter(isExpense) : [];
    } catch {
      list = [];
    }
  }
  remember(uid, raw, list);
  return list;
}

export function writeExpenses(uid: string, expenses: Expense[]) {
  const raw = JSON.stringify(expenses);
  localStorage.setItem(expenseStorageKey(uid), raw);
  remember(uid, raw, expenses);
  listeners.forEach((listener) => listener());
}

export function subscribeExpenses(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function validateExpense(input: {
  description: string;
  amount: number;
  currency: string;
  date: string;
}): string | null {
  if (!input.description.trim()) return 'Describe the expense.';
  if (!Number.isFinite(input.amount) || input.amount <= 0) return 'Enter an amount greater than zero.';
  if (!/^[A-Za-z]{3}$/.test(input.currency.trim())) return 'Choose a currency.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return 'Choose the date this cost was incurred.';
  return null;
}

export function createExpense(input: {
  description: string;
  category: string;
  amount: number;
  currency: string;
  date: string;
  now?: Date;
}): Expense {
  return {
    id: crypto.randomUUID(),
    description: input.description.trim(),
    category: input.category.trim() || 'Other',
    amount: input.amount,
    currency: input.currency.trim().toUpperCase(),
    date: input.date,
    createdAt: (input.now || new Date()).toISOString(),
  };
}

export interface ExpenseSummary {
  total: number;
  byCategory: { category: string; total: number; count: number }[];
  unconverted: string[];
}

export function summarizeExpenses(
  expenses: Expense[],
  targetCurrency: string,
  convert: (amount: number, from: string, to: string) => number | null
): ExpenseSummary {
  const target = (targetCurrency || 'USD').trim().toUpperCase() || 'USD';
  const totals = new Map<string, { total: number; count: number }>();
  const unconverted = new Set<string>();
  let grandTotal = 0;

  for (const expense of expenses) {
    const code = (expense.currency || target).trim().toUpperCase() || target;
    const converted = code === target ? expense.amount : convert(expense.amount, code, target);
    if (converted === null) {
      unconverted.add(code);
      continue;
    }
    grandTotal += converted;
    const prev = totals.get(expense.category) || { total: 0, count: 0 };
    totals.set(expense.category, { total: prev.total + converted, count: prev.count + 1 });
  }

  return {
    total: Math.round(grandTotal * 100) / 100,
    byCategory: [...totals.entries()]
      .map(([category, info]) => ({
        category,
        total: Math.round(info.total * 100) / 100,
        count: info.count,
      }))
      .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category)),
    unconverted: [...unconverted].sort(),
  };
}
