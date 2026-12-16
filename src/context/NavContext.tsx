import React, { createContext, useContext, useState, useCallback } from 'react';

export type AppTab =
  | 'analytics'
  | 'invoices'
  | 'quotations'
  | 'statements'
  | 'inventory'
  | 'payroll'
  | 'reports'
  | 'clients'
  | 'settings';

export type NavIntent = 'new-invoice' | null;

interface NavContextType {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  goTo: (tab: AppTab, intent?: Exclude<NavIntent, null>) => void;
  intent: NavIntent;
  clearIntent: () => void;
  openQuickCreate: boolean;
  setOpenQuickCreate: (open: boolean) => void;
}

const NavContext = createContext<NavContextType | undefined>(undefined);

export const NavProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<AppTab>('analytics');
  const [intent, setIntent] = useState<NavIntent>(null);
  const [openQuickCreate, setOpenQuickCreate] = useState(false);

  const goTo = useCallback((tab: AppTab, next?: Exclude<NavIntent, null>) => {
    setActiveTab(tab);
    setIntent(next ?? null);
    setOpenQuickCreate(false);
  }, []);

  const clearIntent = useCallback(() => setIntent(null), []);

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
