import { useSyncExternalStore } from 'react';
import { readExpenses, subscribeExpenses, type Expense } from '../utils/expenses';

export function useExpenses(uid: string): Expense[] {
  return useSyncExternalStore(
    subscribeExpenses,
    () => readExpenses(uid),
    () => readExpenses(uid)
  );
}
