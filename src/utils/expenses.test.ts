import { beforeEach, describe, expect, it } from 'vitest';
import { snapshotLocalBooks } from './account-sync';
import { createExpense, readExpenses, validateExpense, writeExpenses } from './expenses';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

describe('expenses', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: new MemoryStorage(),
    });
  });

  it('rejects a blank expense and stores a valid one for account sync', () => {
    expect(validateExpense({ description: 'Fuel', amount: 0, currency: 'USD', date: '2026-12-17' })).toMatch(/amount/i);
    const expense = createExpense({
      description: '  Fuel  ',
      category: 'Transport',
      amount: 40,
      currency: 'usd',
      date: '2026-12-17',
      now: new Date('2026-12-17T08:00:00.000Z'),
    });
    expect(expense.description).toBe('Fuel');
    expect(expense.currency).toBe('USD');
    writeExpenses('user-1', [expense]);
    expect(readExpenses('user-1')).toEqual([expense]);
    expect(snapshotLocalBooks('user-1').expenses).toEqual([expense]);
  });

  it('ignores a damaged expense record', () => {
    localStorage.setItem('expenses_user-2', JSON.stringify([{ nope: true }, null]));
    expect(readExpenses('user-2')).toEqual([]);
  });

  it('summarizes expenses by category with currency conversion', async () => {
    const { summarizeExpenses } = await import('./expenses');
    const summary = summarizeExpenses(
      [
        { id: '1', description: 'Fuel', category: 'Transport', amount: 50, currency: 'USD', date: '2026-12-01', createdAt: 't1' },
        { id: '2', description: 'Toll', category: 'Transport', amount: 185, currency: 'ZAR', date: '2026-12-02', createdAt: 't2' },
        { id: '3', description: 'Rent', category: 'Rent', amount: 200, currency: 'USD', date: '2026-12-03', createdAt: 't3' },
        { id: '4', description: 'Legacy', category: 'Other', amount: 100, currency: 'ZWL', date: '2026-12-04', createdAt: 't4' },
      ],
      'USD',
      (amount, from, to) => (from === 'ZAR' && to === 'USD' ? amount / 18.5 : null)
    );
    expect(summary.total).toBe(260);
    expect(summary.byCategory).toEqual([
      { category: 'Rent', total: 200, count: 1 },
      { category: 'Transport', total: 60, count: 2 },
    ]);
    expect(summary.unconverted).toEqual(['ZWL']);
  });
});
