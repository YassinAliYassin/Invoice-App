import React, { createContext, useContext, useState, useCallback } from 'react';
import type { DocumentPrefill } from '../utils/services';

export type AppTab =
  | 'analytics'
  | 'invoices'
  | 'quotations'
  | 'statements'
  | 'inventory'
  | 'payroll'
  | 'reports'
  | 'clients'
  | 'expenses'
  | 'services'
  | 'settings';

export type NavIntent = 'new-invoice' | 'new-client' | 'new-expense' | null;

export type DashboardPeriod = 'month' | 'quarter' | 'year' | 'all';

export type SettingsView = 'profile' | 'preferences';

interface NavContextType {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  goTo: (tab: AppTab, intent?: Exclude<NavIntent, null>) => void;
  intent: NavIntent;
  clearIntent: () => void;
  openQuickCreate: boolean;
  setOpenQuickCreate: (open: boolean) => void;
  period: DashboardPeriod;
  setPeriod: (period: DashboardPeriod) => void;
  settingsView: SettingsView;
  setSettingsView: (view: SettingsView) => void;
  selectedInvoiceId: string | null;
  openInvoice: (id: string) => void;
  clearSelectedInvoice: () => void;
  pendingDocument: DocumentPrefill | null;
  openDocumentPrefill: (prefill: DocumentPrefill) => void;
  clearPendingDocument: () => void;
}

const NavContext = createContext<NavContextType | undefined>(undefined);

export const NavProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<AppTab>('analytics');
  const [intent, setIntent] = useState<NavIntent>(null);
  const [openQuickCreate, setOpenQuickCreate] = useState(false);
  const [period, setPeriod] = useState<DashboardPeriod>('month');
  const [settingsView, setSettingsView] = useState<SettingsView>('preferences');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [pendingDocument, setPendingDocument] = useState<DocumentPrefill | null>(null);

  const goTo = useCallback((tab: AppTab, next?: Exclude<NavIntent, null>) => {
    setActiveTab(tab);
    setIntent(next ?? null);
    setOpenQuickCreate(false);
  }, []);

  const openInvoice = useCallback((id: string) => {
    setSelectedInvoiceId(id);
    setActiveTab('invoices');
    setOpenQuickCreate(false);
  }, []);

  const openDocumentPrefill = useCallback((prefill: DocumentPrefill) => {
    setPendingDocument(prefill);
    setActiveTab(prefill.kind === 'quote' ? 'quotations' : 'invoices');
    setOpenQuickCreate(false);
  }, []);

  const clearSelectedInvoice = useCallback(() => setSelectedInvoiceId(null), []);
  const clearIntent = useCallback(() => setIntent(null), []);
  const clearPendingDocument = useCallback(() => setPendingDocument(null), []);

  return (
    <NavContext.Provider
      value={{
        activeTab,
        setActiveTab,
        goTo,
        intent,
        clearIntent,
        openQuickCreate,
        setOpenQuickCreate,
        period,
        setPeriod,
        settingsView,
        setSettingsView,
        selectedInvoiceId,
        openInvoice,
        clearSelectedInvoice,
        pendingDocument,
        openDocumentPrefill,
        clearPendingDocument,
      }}
    >
      {children}
    </NavContext.Provider>
  );
};

export const useNav = () => {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error('useNav must be used within NavProvider');
  return ctx;
};
