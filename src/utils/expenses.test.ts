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
});
