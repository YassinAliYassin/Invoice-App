import type { AppTab, NavIntent } from '../context/NavContext';

const TABS: AppTab[] = [
  'analytics',
  'invoices',
  'quotations',
  'statements',
  'inventory',
  'payroll',
  'reports',
  'clients',
  'expenses',
  'services',
  'settings',
];

const CREATE: Record<string, { tab: AppTab; intent?: Exclude<NavIntent, null> }> = {
  invoice: { tab: 'invoices', intent: 'new-invoice' },
  quotation: { tab: 'quotations' },
  client: { tab: 'clients', intent: 'new-client' },
  expense: { tab: 'expenses', intent: 'new-expense' },
};

export interface LaunchRequest {
  tab: AppTab | null;
  intent: Exclude<NavIntent, null> | null;
}

/** Read a home-screen shortcut or shared link such as `/?create=invoice`. */
export function readLaunchRequest(search: string): LaunchRequest | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const create = params.get('create');
  if (create && CREATE[create]) {
    const target = CREATE[create];
    return { tab: target.tab, intent: target.intent ?? null };
  }
  const tab = params.get('tab');
  if (tab && (TABS as string[]).includes(tab)) {
    return { tab: tab as AppTab, intent: null };
  }
  return null;
}
