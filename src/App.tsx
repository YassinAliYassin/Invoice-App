import React, { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { BusinessProvider, useBusiness } from './context/BusinessContext';
import { NavProvider, useNav, AppTab, DashboardPeriod, SettingsView } from './context/NavContext';
import { AuthPage } from './components/AuthPage';
import { QuickCreateModal } from './components/QuickCreateModal';
import { MobileTabBar } from './components/MobileTabBar';
import { MoreSheet } from './components/MoreSheet';
import { InstallBanner } from './components/InstallBanner';
import { readLaunchRequest } from './utils/launch';
import { isServicesPath, type DocumentPrefill } from './utils/services';
import { getSyncStatus, pushSignedInBooks, subscribeSyncStatus } from './utils/account-sync';
import {
  LayoutGrid,
  FileSpreadsheet,
  FileCheck,
  Landmark,
  Package,
  Users,
  SlidersHorizontal,
  LogOut,
  Loader2,
  AlertCircle,
  PieChart,
  Wallet,
  ArrowDownRight,
  Building2,
  Briefcase,
  type LucideIcon,
} from 'lucide-react';

const AnalyticsModule = lazy(() =>
  import('./components/AnalyticsModule').then((mod) => ({ default: mod.AnalyticsModule }))
);
const InvoiceModule = lazy(() =>
  import('./components/InvoiceModule').then((mod) => ({ default: mod.InvoiceModule }))
);
const QuotationModule = lazy(() =>
  import('./components/QuotationModule').then((mod) => ({ default: mod.QuotationModule }))
);
const StatementModule = lazy(() =>
  import('./components/StatementModule').then((mod) => ({ default: mod.StatementModule }))
);
const InventoryModule = lazy(() =>
  import('./components/InventoryModule').then((mod) => ({ default: mod.InventoryModule }))
);
const ReportsModule = lazy(() =>
  import('./components/ReportsModule').then((mod) => ({ default: mod.ReportsModule }))
);
const PayrollModule = lazy(() =>
  import('./components/PayrollModule').then((mod) => ({ default: mod.PayrollModule }))
);
const ClientModule = lazy(() =>
  import('./components/ClientModule').then((mod) => ({ default: mod.ClientModule }))
);
const ExpensesModule = lazy(() =>
  import('./components/ExpensesModule').then((mod) => ({ default: mod.ExpensesModule }))
);
const SettingsModule = lazy(() =>
  import('./components/SettingsModule').then((mod) => ({ default: mod.SettingsModule }))
);
const ServicesModule = lazy(() =>
  import('./components/ServicesModule').then((mod) => ({ default: mod.ServicesModule }))
);

const LoadingScreen: React.FC = () => (
  <div className="safe-page w-full flex flex-col items-center justify-center bg-[#f4f7f8] gap-4">
    <div className="w-11 h-11 rounded-[11px] bg-[#16a477] flex items-center justify-center font-black text-white text-lg">
      Z
    </div>
    <div className="flex items-center gap-2 text-sm text-[#718096] font-medium">
      <Loader2 className="w-4 h-4 animate-spin text-[#16a477]" />
      Loading ZimInvoice…
    </div>
  </div>
);

const navigationItems: {
  id: AppTab;
  label: string;
  icon: LucideIcon;
  group: 'Workspace' | 'Manage';
  settingsView?: SettingsView;
}[] = [
  { id: 'analytics', label: 'Overview', icon: LayoutGrid, group: 'Workspace' },
  { id: 'invoices', label: 'Invoices', icon: FileSpreadsheet, group: 'Workspace' },
  { id: 'quotations', label: 'Quotations', icon: FileCheck, group: 'Workspace' },
  { id: 'clients', label: 'Customers', icon: Users, group: 'Workspace' },
  { id: 'services', label: 'Services', icon: Briefcase, group: 'Workspace' },
  { id: 'expenses', label: 'Expenses', icon: ArrowDownRight, group: 'Workspace' },
  { id: 'statements', label: 'Statements', icon: Landmark, group: 'Workspace' },
  { id: 'inventory', label: 'Catalogue', icon: Package, group: 'Workspace' },
  { id: 'payroll', label: 'Payroll', icon: Wallet, group: 'Workspace' },
  { id: 'reports', label: 'Reports', icon: PieChart, group: 'Workspace' },
  { id: 'settings', label: 'Business profile', icon: Building2, group: 'Manage', settingsView: 'profile' },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal, group: 'Manage', settingsView: 'preferences' },
];

function pageTitle(tab: AppTab, view: SettingsView): string {
  if (tab === 'settings') return view === 'profile' ? 'Business profile' : 'Settings';
  return navigationItems.find((item) => item.id === tab && !item.settingsView)?.label || 'Overview';
}

function initials(name?: string | null, email?: string | null): string {
  const trimmed = name?.trim();
  if (trimmed) {
    const parts = trimmed.split(/\s+/);
    return `${parts[0][0] || ''}${parts[1]?.[0] || ''}`.toUpperCase() || 'ZI';
  }
  const fromEmail = (email || '').replace(/[^a-zA-Z]/g, '');
  return (fromEmail.slice(0, 2) || 'ZI').toUpperCase();
}

const PERIODS: { id: DashboardPeriod; label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: 'quarter', label: 'This quarter' },
  { id: 'year', label: 'This year' },
  { id: 'all', label: 'All time' },
];

const AppShell: React.FC = () => {
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [syncBannerDismissed, setSyncBannerDismissed] = useState(false);
  const syncStatus = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getSyncStatus);
  const {
    activeTab,
    setActiveTab,
    goTo,
    setOpenQuickCreate,
    period,
    setPeriod,
    settingsView,
    setSettingsView,
    openDocumentPrefill,
  } = useNav();
  const { user, loading, logOutProcess, isSyncing, usingLocalAuth, errorLog, clearError } = useBusiness();
  const todayLabel = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'c' || e.key === 'C') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        setOpenQuickCreate(true);
      }
      if (e.key === 'Escape') {
        setOpenQuickCreate(false);
        setAccountOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpenQuickCreate]);

  useEffect(() => {
    if (!user || loading) return;
    if (isServicesPath(window.location.pathname)) goTo('services');
    const launch = readLaunchRequest(window.location.search);
    if (launch?.tab) goTo(launch.tab, launch.intent ?? undefined);
    if (launch) window.history.replaceState(null, '', window.location.pathname);
    const stored = window.sessionStorage.getItem('ziminvoice_service_prefill');
    if (stored) {
      window.sessionStorage.removeItem('ziminvoice_service_prefill');
      try {
        openDocumentPrefill(JSON.parse(stored) as DocumentPrefill);
      } catch {
        /* ignore a damaged prefill */
      }
    }
  }, [goTo, loading, openDocumentPrefill, user]);

  useEffect(() => {
    if (syncStatus.state === 'error') setSyncBannerDismissed(false);
  }, [syncStatus.state, syncStatus.error]);

  const [publicSignIn, setPublicSignIn] = useState(false);

  useEffect(() => {
    const onPop = () => {
      if (!user) return;
      if (isServicesPath(window.location.pathname)) setActiveTab('services');
      else if (activeTab === 'services') setActiveTab('analytics');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [activeTab, setActiveTab, user]);

  useEffect(() => {
    if (!user || loading) return;
    const next = activeTab === 'services' ? '/services' : '/';
    if (window.location.pathname === '/' || isServicesPath(window.location.pathname)) {
      if (window.location.pathname !== next) window.history.replaceState(null, '', next);
    }
  }, [activeTab, loading, user]);

  if (loading && !user) return <LoadingScreen />;
  if (!user && isServicesPath(window.location.pathname) && !publicSignIn) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <ServicesModule
          signedIn={false}
          publicPage
          onRequireSignIn={() => setPublicSignIn(true)}
          onOpenApp={() => setPublicSignIn(true)}
        />
      </Suspense>
    );
  }
  if (!user) {
    return (
      <div>
        {isServicesPath(window.location.pathname) && (
          <div className="bg-[#10243a] text-white text-xs px-4 py-3 flex justify-between gap-3">
            <span>Sign in to post, reply, report, or view contact details.</span>
            <a href="/services" className="text-[#70dfba] font-bold no-underline">
              Back to Services
            </a>
          </div>
        )}
        <AuthPage />
      </div>
    );
  }
  if (loading) return <LoadingScreen />;

  const syncPath = (tab: AppTab) => {
    const next = tab === 'services' ? '/services' : '/';
    if (window.location.pathname !== next) window.history.pushState(null, '', next);
  };

  const openNav = (item: (typeof navigationItems)[number]) => {
    if (item.settingsView) setSettingsView(item.settingsView);
    setActiveTab(item.id);
    syncPath(item.id);
    setMoreOpen(false);
    setAccountOpen(false);
  };

  const openTab = (tab: AppTab) => {
    setActiveTab(tab);
    syncPath(tab);
    setMoreOpen(false);
    setAccountOpen(false);
  };

  const renderModule = () => {
    switch (activeTab) {
      case 'analytics':
        return <AnalyticsModule />;
      case 'invoices':
        return <InvoiceModule />;
      case 'quotations':
        return <QuotationModule />;
      case 'statements':
        return <StatementModule />;
      case 'inventory':
        return <InventoryModule />;
      case 'payroll':
        return <PayrollModule />;
      case 'reports':
        return <ReportsModule />;
      case 'clients':
        return <ClientModule />;
      case 'expenses':
        return <ExpensesModule />;
      case 'settings':
        return <SettingsModule />;
      case 'services':
        return (
          <ServicesModule
            signedIn
            onRequireSignIn={() => undefined}
          />
        );
      default:
        return <AnalyticsModule />;
    }
  };

  const title = pageTitle(activeTab, settingsView);

  return (
    <div className="app-shell flex bg-[#f4f7f8] text-[#172b3d] font-sans overflow-hidden selection:bg-[#d8f3e9] selection:text-[#10243a]">
      <aside
        className="nav-drawer hidden min-[721px]:flex relative inset-y-0 left-0 z-50 h-dvh max-h-dvh overflow-hidden w-[248px] shrink-0 bg-[#10243a] text-[#d9e5ed] flex-col gap-7"
      >
        <div className="flex items-center gap-[11px] px-2.5 text-white font-extrabold text-[20px] tracking-[-0.5px]">
          <div className="w-[34px] h-[34px] rounded-[11px] bg-[#16a477] grid place-items-center text-white font-black shrink-0">
            Z
          </div>
          <div className="leading-none">
            ZimInvoice
            <small className="block text-[10px] text-[#9fb2c1] font-medium tracking-[1.4px] mt-0.5">
              BUSINESS MADE SIMPLE
            </small>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 flex flex-col gap-7">
          {(['Workspace', 'Manage'] as const).map((group) => (
            <div key={group}>
              <p className="text-[10px] uppercase tracking-[1.5px] text-[#8298aa] px-3 mb-2">{group}</p>
              <nav className="grid gap-[5px]">
                {navigationItems
                  .filter((item) => item.group === group)
                  .map((item) => {
                    const Icon = item.icon;
                    const isActive = item.settingsView
                      ? activeTab === 'settings' && settingsView === item.settingsView
                      : activeTab === item.id;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => openNav(item)}
                        className={`border-0 text-left min-h-11 px-3 py-3 rounded-[10px] flex gap-3 items-center text-[13px] cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-[#203d55] text-white shadow-[inset_3px_0_0_#16a477]'
                            : 'bg-transparent text-[#c6d4de] hover:bg-[#203d55] hover:text-white'
                        }`}
                      >
                        <Icon className="w-[19px] h-[19px] shrink-0" strokeWidth={1.75} />
                        {item.label}
                      </button>
                    );
                  })}
              </nav>
            </div>
          ))}

        <div className="mt-auto shrink-0 bg-[#1a354c] border border-[#2c4b62] rounded-[14px] p-[15px]">
          <strong className="block text-white text-[13px] mb-1.5">Built for business in Zimbabwe.</strong>
          <p className="hidden min-[721px]:block text-[11px] leading-relaxed text-[#adc0ce] m-0 mb-2">
            Keep your invoices, customers and everyday numbers organised in one place.
          </p>
          <p className="text-[10px] text-[#9fb2c1] mb-2">
            {usingLocalAuth ? 'Saved in this browser.' : 'Saved to your account.'}
            {isSyncing || syncStatus.state === 'syncing'
              ? ' Syncing…'
              : syncStatus.state === 'error'
                ? ' Sync paused.'
                : syncStatus.state === 'synced' && syncStatus.lastSyncedAt
                  ? ` Synced ${new Date(syncStatus.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                  : ''}
            {syncStatus.state === 'error' && (
              <button
                type="button"
                onClick={() => void pushSignedInBooks()}
                className="ml-1.5 underline text-[#f2b84b] bg-transparent border-0 p-0 cursor-pointer text-[10px] font-bold"
              >
                Retry
              </button>
            )}
          </p>
          <button
            type="button"
            onClick={() => openNav(navigationItems.find((item) => item.id === 'reports')!)}
            className="min-h-11 inline-flex items-center text-[#70dfba] text-[11px] font-bold cursor-pointer bg-transparent border-0 px-0"
          >
            Explore features →
          </button>
        </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 h-full overflow-y-auto overflow-x-hidden bg-[#f4f7f8]">
        <div className="app-main-frame max-w-[1400px] mx-auto">
          <InstallBanner />
          <header className="app-topbar sticky top-0 z-20 bg-[#f4f7f8]/95 backdrop-blur-sm pb-[30px] max-[720px]:pb-[14px] flex justify-between items-center gap-3">
            <div className="flex items-center min-w-0">
              <div className="min-w-0">
                <div className="text-[#718096] text-xs mb-[5px] truncate max-[720px]:hidden">{todayLabel}</div>
                <h1 className="text-[25px] max-[720px]:text-[22px] tracking-[-0.7px] m-0 text-[#10243a] font-bold truncate">
                  {title}
                </h1>
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              {activeTab === 'analytics' && (
                <select
                  aria-label="Working period"
                  value={period}
                  onChange={(event) => setPeriod(event.target.value as DashboardPeriod)}
                  className="max-[720px]:hidden border border-[#e7edf1] bg-white py-2.5 px-3 rounded-[9px] text-[#536577] text-xs cursor-pointer"
                >
                  {PERIODS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative">
                <button
                  type="button"
                  title={user.email || 'Your account'}
                  aria-label="Account menu"
                  aria-expanded={accountOpen}
                  onClick={() => setAccountOpen((open) => !open)}
                  className="w-11 h-11 rounded-full grid place-items-center bg-[#d8f3e9] text-[#087653] text-xs font-extrabold cursor-pointer overflow-hidden"
                >
                  {'photoURL' in user && user.photoURL ? (
                    <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    initials(user.displayName, user.email)
                  )}
                </button>
                {accountOpen && (
                  <div className="absolute right-0 top-12 z-30 w-56 rounded-[14px] border border-[#e7edf1] bg-white p-3 shadow-[0_12px_34px_rgba(16,36,58,0.08)]">
                    <p className="text-xs font-bold text-[#10243a] truncate">{user.displayName || 'Your account'}</p>
                    <p className="text-[11px] text-[#718096] truncate">{user.email || ''}</p>
                    <button
                      type="button"
                      onClick={() => void logOutProcess()}
                      className="mt-3 min-h-11 w-full inline-flex items-center gap-2 text-xs font-bold text-[#d95b5b] cursor-pointer bg-transparent border-0 px-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {errorLog && (
            <div className="mb-4 flex items-start gap-2.5 bg-[#ffeded] border border-[#f3c7c7] text-[#b34545] text-xs rounded-[14px] p-3.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1 leading-relaxed">{errorLog}</span>
              <button
                type="button"
                onClick={clearError}
                className="text-[#d95b5b] hover:text-[#b34545] font-bold cursor-pointer px-1"
              >
                ✕
              </button>
            </div>
          )}

          {syncStatus.state === 'error' && syncStatus.error && !syncBannerDismissed && (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center gap-2.5 bg-[#fff5df] border border-[#f2e2b8] text-[#9a6a08] text-xs rounded-[14px] p-3.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="flex-1 min-w-[180px] leading-relaxed">{syncStatus.error}</span>
              <button
                type="button"
                onClick={() => void pushSignedInBooks()}
                className="rounded-md bg-[#9a6a08] px-3 py-1.5 text-[11px] font-bold text-white border-0 cursor-pointer"
              >
                Retry sync
              </button>
              <button
                type="button"
                onClick={() => setSyncBannerDismissed(true)}
                aria-label="Dismiss sync warning"
                className="text-[#9a6a08] font-bold cursor-pointer bg-transparent border-0 px-1"
              >
                ✕
              </button>
            </div>
          )}

          <div className="animate-fade-in">
            <Suspense
              fallback={
                <div className="flex items-center gap-2 text-sm text-[#718096] font-medium py-16 justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-[#16a477]" />
                  Loading…
                </div>
              }
            >
              {renderModule()}
            </Suspense>
          </div>
        </div>
      </main>

      <MoreSheet
        open={moreOpen}
        activeTab={activeTab}
        settingsView={settingsView}
        onClose={() => setMoreOpen(false)}
        onSelect={(tab, view) => {
          if (view) setSettingsView(view);
          setActiveTab(tab);
          const next = tab === 'services' ? '/services' : '/';
          if (window.location.pathname !== next) window.history.pushState(null, '', next);
          setMoreOpen(false);
          setAccountOpen(false);
        }}
      />
      <MobileTabBar
        activeTab={activeTab}
        moreOpen={moreOpen}
        onSelect={openTab}
        onCreate={() => {
          setMoreOpen(false);
          setAccountOpen(false);
          setOpenQuickCreate(true);
        }}
        onMore={() => {
          setAccountOpen(false);
          setMoreOpen((open) => !open);
        }}
      />
      <QuickCreateModal />
    </div>
  );
};

const AppContent: React.FC = () => (
  <NavProvider>
    <AppShell />
  </NavProvider>
);

export default function App() {
  return (
    <BusinessProvider>
      <AppContent />
    </BusinessProvider>
  );
}
