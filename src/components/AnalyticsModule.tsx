import React, { useEffect, useMemo, useState } from 'react';
import { useBusiness } from '../context/BusinessContext';
import { useNav, type DashboardPeriod } from '../context/NavContext';
import { useExpenses } from './useExpenses';
import { StatCard } from './ui/StatCard';
import { formatMoney } from '../utils/currencies';
import {
  areaPath,
  comparisonPhrase,
  dashboardTotals,
  displayStatus,
  incomeSeries,
  localIso,
  periodPhrase,
  recentInvoices,
  seriesHasValue,
  smoothLine,
  type ChartPoint,
} from '../utils/dashboard';
import { generateFinancialAdvice } from '../utils/email-service';
import {
  AlertTriangle,
  ArrowDownRight,
  BarChart3,
  CheckCircle2,
  Circle,
  Clock3,
  FileText,
  Plus,
  Receipt,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';

const PERIODS: { id: DashboardPeriod; label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: 'quarter', label: 'This quarter' },
  { id: 'year', label: 'This year' },
  { id: 'all', label: 'All time' },
];

export const AnalyticsModule: React.FC = () => {
  const {
    invoices,
    payments,
    clients,
    inventory,
    quotations,
    settings,
    saveSettings,
    user,
    convertCurrency,
  } = useBusiness();
  const { goTo, period, setPeriod, setSettingsView } = useNav();
  const expenses = useExpenses(user?.uid || 'local-user');
  const [adviceSummary, setAdviceSummary] = useState('');
  const [adviceBullets, setAdviceBullets] = useState<string[]>([]);
  const [loadingAdvice, setLoadingAdvice] = useState(false);
  const [errorLocal, setErrorLocal] = useState('');
  const [dismissOnboarding, setDismissOnboarding] = useState(() => {
    try {
      return localStorage.getItem('invoicestack_onboarding_done') === '1';
    } catch {
      return false;
    }
  });

  const now = useMemo(() => new Date(), []);
  const currency = settings.defaultCurrency || 'USD';
  const today = localIso(now);

  const totals = useMemo(
    () =>
      dashboardTotals(
        invoices,
        payments,
        expenses,
        period,
        now,
        currency,
        convertCurrency
      ),
    [invoices, payments, expenses, period, now, currency, convertCurrency]
  );

  const series = useMemo(
    () => incomeSeries(invoices, period, now, currency, convertCurrency),
    [invoices, period, now, currency, convertCurrency]
  );

  const latest = useMemo(
    () => recentInvoices(invoices, period, now, 6),
    [invoices, period, now]
  );

  const money = (amount: number) => formatMoney(amount, currency);
  const lowStockItems = inventory.filter(
    (item) => (item.type || 'product') !== 'service' && item.quantity <= item.minStockLevel
  );

  const handleGetAdvice = async () => {
    setLoadingAdvice(true);
    setErrorLocal('');
    setAdviceSummary('');
    setAdviceBullets([]);
    try {
      try {
        const resp = await fetch('/api/financial-advice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            stats: {
              totalRevenue: totals.income,
              totalPaid: totals.income - totals.outstanding,
              totalOutstanding: totals.outstanding,
            },
            invoicesCount: invoices.length,
            clientsCount: clients.length,
            lowStockItems: lowStockItems.map((item) => ({
              name: item.name,
              quantity: item.quantity,
              minStockLevel: item.minStockLevel,
            })),
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          setAdviceSummary(data.summary);
          setAdviceBullets(data.recommendations || []);
          return;
        }
      } catch {
        /* offline */
      }
      const local = generateFinancialAdvice({
        totalRevenue: totals.income,
        totalPaid: Math.max(0, totals.income - totals.outstanding),
        totalOutstanding: totals.outstanding,
        invoicesCount: invoices.length,
        clientsCount: clients.length,
        lowStockCount: lowStockItems.length,
      });
      setAdviceSummary(local.summary);
      setAdviceBullets(local.recommendations);
    } catch (err: unknown) {
      setErrorLocal(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setLoadingAdvice(false);
    }
  };

  useEffect(() => {
    if (invoices.length > 0 && !adviceSummary && !loadingAdvice) {
      void handleGetAdvice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices.length]);

  const profileReady =
    Boolean(settings.businessName && settings.businessName !== 'My Business') &&
    Boolean(settings.businessEmail);
  const needsBusinessDetails = !settings.businessAddress?.trim();
  const setupSteps = [
    { id: 'profile', label: 'Company profile', done: profileReady, tab: 'settings' as const },
    { id: 'clients', label: 'Add a customer', done: clients.length > 0, tab: 'clients' as const },
    { id: 'catalog', label: 'Add catalogue items', done: inventory.length > 0, tab: 'inventory' as const },
    { id: 'quote', label: 'Create a quotation', done: quotations.length > 0, tab: 'quotations' as const },
    { id: 'invoice', label: 'Issue an invoice', done: invoices.length > 0, tab: 'invoices' as const },
  ];
  const setupDone = setupSteps.filter((step) => step.done).length;
  const showOnboarding = !dismissOnboarding && setupDone < setupSteps.length;
  const compare = comparisonPhrase(period);
  const phrase = periodPhrase(period);
  const firstName =
    user?.displayName?.split(' ')[0] ||
    (settings.businessName && settings.businessName !== 'My Business'
      ? settings.businessName.split(' ')[0]
      : '');

  return (
    <div className="flex flex-col gap-4 pb-4">
      <section className="flex flex-col gap-3 mb-1 min-[721px]:flex-row min-[721px]:items-center min-[721px]:justify-between min-[721px]:gap-4">
        <div className="min-w-0">
          <h2 className="text-[17px] leading-snug m-0 text-[#10243a] font-bold">
            {firstName ? `Good day, ${firstName}` : 'Good day, welcome back'}{' '}
            <span aria-hidden="true">👋</span>
          </h2>
          <p className="mt-[7px] mb-0 text-[#718096] text-[13px]">
            Here’s what’s happening with your business.
          </p>
        </div>
        <div className="flex items-center gap-2 min-[721px]:shrink-0">
          <select
            aria-label="Working period"
            value={period}
            onChange={(event) => setPeriod(event.target.value as DashboardPeriod)}
            className="min-[721px]:hidden min-h-11 flex-1 border border-[#e7edf1] bg-white py-2.5 px-3 rounded-[9px] text-[#536577] cursor-pointer"
          >
            {PERIODS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <button type="button" className="btn-primary flex-1 min-[721px]:flex-none" onClick={() => goTo('invoices', 'new-invoice')}>
            <Plus className="w-3.5 h-3.5" />
            Create invoice
          </button>
        </div>
      </section>

      {needsBusinessDetails && (
        <form
          className="rounded-[14px] border border-[#e7edf1] bg-white p-5 grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const address = String(form.get('businessAddress') || '').trim();
            if (!address) {
              setErrorLocal('Add the address that should print on invoices.');
              return;
            }
            setErrorLocal('');
            void saveSettings({
              ...settings,
              businessName: String(form.get('businessName') || '').trim() || settings.businessName,
              businessEmail: String(form.get('businessEmail') || '').trim(),
              businessPhone: String(form.get('businessPhone') || '').trim(),
              businessAddress: address,
              taxId: String(form.get('taxId') || '').trim(),
            });
          }}
        >
          <div className="sm:col-span-2">
            <h3 className="text-base font-bold text-[#10243a] m-0">Set up your business</h3>
            <p className="mt-1 text-sm text-[#718096]">
              These details print on every invoice and PDF. Nothing is loaded for you.
            </p>
          </div>
          <input name="businessName" required placeholder="Business name" defaultValue={settings.businessName === 'My Business' ? '' : settings.businessName} className="input-modern" />
          <input name="businessEmail" type="email" required placeholder="Email" defaultValue={settings.businessEmail} className="input-modern" />
          <input name="businessPhone" placeholder="Phone" defaultValue={settings.businessPhone} className="input-modern" />
          <input name="taxId" placeholder="VAT number" defaultValue={settings.taxId} className="input-modern" />
          <textarea name="businessAddress" placeholder="Address" defaultValue={settings.businessAddress} rows={2} className="sm:col-span-2 input-modern" />
          <button type="submit" className="btn-primary sm:col-span-2 w-fit">Save business details</button>
        </form>
      )}

      {showOnboarding && (
        <div className="rounded-[14px] border border-[#e7edf1] bg-white p-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="text-base font-bold text-[#10243a] m-0">Getting started</h3>
              <p className="text-sm text-[#718096] mt-1 max-w-md">
                Add your address, a customer, then your first quote or invoice.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-[#718096]">
                {setupDone} of {setupSteps.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  setDismissOnboarding(true);
                  localStorage.setItem('invoicestack_onboarding_done', '1');
                }}
                className="min-h-11 text-xs text-[#718096] underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
          <div className="w-full bg-[#e7edf1] h-1.5 rounded-full overflow-hidden mb-4">
            <div
              className="h-full bg-[#16a477] rounded-full transition-all duration-500"
              style={{ width: `${(setupDone / setupSteps.length) * 100}%` }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {setupSteps.map((step) => (
              <button
                key={step.id}
                type="button"
                onClick={() => {
                  if (step.tab === 'settings') setSettingsView('profile');
                  goTo(step.tab);
                }}
                className="min-h-11 flex items-center gap-2 rounded-[9px] px-3 py-2 text-left text-xs cursor-pointer bg-[#f4f7f8] border border-[#e7edf1] text-[#172b3d] hover:border-[#16a477]"
              >
                {step.done ? (
                  <CheckCircle2 className="w-4 h-4 text-[#16a477] shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-[#718096] shrink-0" />
                )}
                <span className={step.done ? 'line-through text-[#718096]' : 'font-semibold'}>{step.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <section className="grid grid-cols-4 max-[1050px]:grid-cols-2 max-[390px]:grid-cols-2 gap-3.5 max-[720px]:gap-[9px]">
        <StatCard
          label="Total income"
          value={money(totals.income)}
          icon={TrendingUp}
          hint={
            compare ? (
              <>
                {totals.incomeChange == null ? (
                  <span>No earlier period to compare</span>
                ) : (
                  <span className={`font-bold ${totals.incomeChange >= 0 ? 'text-[#0e805d]' : 'text-[#d95b5b]'}`}>
                    {totals.incomeChange >= 0 ? '↑' : '↓'} {Math.abs(totals.incomeChange).toFixed(1)}%
                  </span>
                )}{' '}
                {compare}
              </>
            ) : (
              <span>Invoices issued across all time</span>
            )
          }
        />
        <StatCard
          label="Outstanding"
          value={money(totals.outstanding)}
          icon={Clock3}
          onClick={() => goTo('invoices')}
          hint={
            totals.outstandingCount === 0
              ? 'No unpaid invoices'
              : <>Across <b>{totals.outstandingCount} {totals.outstandingCount === 1 ? 'invoice' : 'invoices'}</b></>
          }
        />
        <StatCard
          label="Total expenses"
          value={money(totals.expenses)}
          icon={ArrowDownRight}
          onClick={() => goTo('expenses')}
          hint={totals.expenses === 0 ? `No costs recorded ${phrase}` : `Recorded ${phrase}`}
        />
        <StatCard
          label="Net cash position"
          value={money(totals.net)}
          icon={Wallet}
          hint="Income less recorded expenses"
        />
      </section>

      {totals.unconverted.length > 0 && (
        <p className="text-[11px] text-[#9a6a08] m-0">
          {totals.unconverted.join(', ')} has no rate, so those amounts are left out of the totals. Add a manual rate in Settings.
        </p>
      )}

      <section className="grid grid-cols-[minmax(0,1.65fr)_minmax(260px,1fr)] max-[1050px]:grid-cols-1 gap-4">
        <article className="bg-white border border-[#e7edf1] rounded-[14px] p-5 max-[720px]:p-[15px]">
          <div className="flex justify-between items-center gap-2.5 mb-[18px]">
            <h2 className="text-sm m-0 text-[#10243a] font-bold">Income overview</h2>
            <button type="button" onClick={() => goTo('reports')} className="text-[11px] text-[#0e805d] font-bold cursor-pointer bg-transparent border-0 p-0">
              View report →
            </button>
          </div>
          <IncomeChart series={series} showPrevious={period !== 'all'} currencyLabel={currency} />
        </article>

        <article className="bg-white border border-[#e7edf1] rounded-[14px] p-5 max-[720px]:p-[15px]">
          <div className="flex justify-between items-center mb-[18px]">
            <h2 className="text-sm m-0 text-[#10243a] font-bold">Quick actions</h2>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <QuickAction icon={<Plus className="w-4 h-4" />} title="Create invoice" detail="Bill a customer" onClick={() => goTo('invoices', 'new-invoice')} />
            <QuickAction icon={<Users className="w-4 h-4" />} title="Add customer" detail="Save client details" onClick={() => goTo('clients', 'new-client')} />
            <QuickAction icon={<ArrowDownRight className="w-4 h-4" />} title="Record expense" detail="Track business costs" onClick={() => goTo('expenses', 'new-expense')} />
            <QuickAction icon={<BarChart3 className="w-4 h-4" />} title="View reports" detail="Understand your numbers" onClick={() => goTo('reports')} />
          </div>
        </article>
      </section>

      <section className="bg-white border border-[#e7edf1] rounded-[14px] p-5 max-[720px]:p-[15px]">
        <div className="flex justify-between items-center gap-2.5 mb-[18px]">
          <h2 className="text-sm m-0 text-[#10243a] font-bold">Recent invoices</h2>
          <button type="button" onClick={() => goTo('invoices')} className="text-[11px] text-[#0e805d] font-bold cursor-pointer bg-transparent border-0 p-0">
            View all invoices →
          </button>
        </div>
        {latest.length === 0 ? (
          <p className="text-sm text-[#98a6b0] text-center py-8 m-0">
            No invoices {period === 'all' ? 'yet' : phrase}. Create one and it will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse whitespace-nowrap">
              <thead>
                <tr>
                  {['Invoice', 'Customer', 'Issue date', 'Due date', 'Amount', 'Status'].map((heading) => (
                    <th key={heading} className="text-left text-[10px] uppercase tracking-[0.8px] text-[#93a1ac] font-bold px-[9px] py-3 border-b border-[#e7edf1]">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {latest.map((invoice) => {
                  const status = displayStatus(invoice, today);
                  return (
                    <tr key={invoice.id}>
                      <td className="text-[11px] px-[9px] py-3.5 border-b border-[#f0f3f5] font-bold text-[#10243a]">{invoice.invoiceNumber}</td>
                      <td className="text-[11px] px-[9px] py-3.5 border-b border-[#f0f3f5] text-[#435567]">{invoice.clientName}</td>
                      <td className="text-[11px] px-[9px] py-3.5 border-b border-[#f0f3f5] text-[#435567] tabular-nums">{formatPrettyDate(invoice.issueDate)}</td>
                      <td className="text-[11px] px-[9px] py-3.5 border-b border-[#f0f3f5] text-[#435567] tabular-nums">{formatPrettyDate(invoice.dueDate)}</td>
                      <td className="text-[11px] px-[9px] py-3.5 border-b border-[#f0f3f5] text-[#435567] tabular-nums">{formatMoney(invoice.total, invoice.currency)}</td>
                      <td className="text-[11px] px-[9px] py-3.5 border-b border-[#f0f3f5]">
                        <StatusPill status={status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-[14px] border border-[#e7edf1] bg-white p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-[11px] bg-[#e9f8f2] text-[#0e805d] flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#10243a] m-0">Smart business advisor</h3>
              <p className="text-xs text-[#718096] mt-0.5 m-0">
                Rule-based insights on cash, risk, and inventory health.
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void handleGetAdvice()} disabled={loadingAdvice} className="btn-primary">
            <RefreshCw className={`w-3.5 h-3.5 ${loadingAdvice ? 'animate-spin' : ''}`} />
            {loadingAdvice ? 'Analyzing…' : 'Refresh insights'}
          </button>
        </div>
        {errorLocal && (
          <div className="bg-[#ffeded] border border-[#f3c7c7] text-[#b34545] rounded-[10px] p-3 text-xs mb-4">
            {errorLocal}
          </div>
        )}
        {(adviceSummary || adviceBullets.length > 0) && (
          <div className="bg-[#f4f7f8] border border-[#e7edf1] rounded-[12px] p-4 space-y-3">
            {adviceSummary && <p className="text-sm text-[#172b3d] leading-relaxed m-0">{adviceSummary}</p>}
            {adviceBullets.length > 0 && (
              <ul className="m-0 pl-0 space-y-2 list-none">
                {adviceBullets.map((bullet, index) => (
                  <li key={index} className="text-sm text-[#435567] leading-relaxed flex gap-2">
                    <span className="text-[#0e805d] font-bold shrink-0">{index + 1}.</span>
                    <span
                      dangerouslySetInnerHTML={{
                        __html: bullet.replace(/\*\*(.*?)\*\*/g, '<strong class="text-[#10243a]">$1</strong>'),
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {!adviceSummary && !adviceBullets.length && !loadingAdvice && (
          <p className="text-center py-6 text-[#98a6b0] text-xs border border-dashed border-[#e7edf1] rounded-[12px] m-0">
            Refresh to generate cashflow and risk recommendations.
          </p>
        )}
        {lowStockItems.length > 0 && (
          <button
            type="button"
            onClick={() => goTo('inventory')}
            className="mt-4 w-full flex items-start gap-2 text-left text-xs text-[#9a6a08] bg-[#fff5df] border border-[#f2e2b8] rounded-[10px] p-3 cursor-pointer"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {lowStockItems.length} catalogue item{lowStockItems.length === 1 ? '' : 's'} below minimum stock.
            </span>
          </button>
        )}
        <p className="mt-4 mb-0 text-[11px] leading-relaxed text-[#98a6b0]">
          <FileText className="w-3 h-3 inline mr-1" />
          Quotations, statements, catalogue, and payroll estimates stay in the sidebar. Tax calculations and statutory figures should be checked before you rely on them.
        </p>
      </section>
    </div>
  );
};

function QuickAction({
  icon,
  title,
  detail,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border border-[#e7edf1] rounded-[11px] p-[13px] text-left bg-white text-[#172b3d] cursor-pointer hover:border-[#9bdcc5] hover:bg-[#f8fdfa]"
    >
      <span className="text-[#0e805d]">{icon}</span>
      <b className="block text-xs mt-[9px] mb-1">{title}</b>
      <span className="text-[10px] text-[#718096]">{detail}</span>
    </button>
  );
}

function StatusPill({ status }: { status: 'paid' | 'pending' | 'overdue' | 'draft' }) {
  const styles = {
    paid: 'bg-[#e7f7f0] text-[#13815e]',
    pending: 'bg-[#fff5df] text-[#9a6a08]',
    overdue: 'bg-[#ffeded] text-[#b34545]',
    draft: 'bg-[#eef3f6] text-[#536577]',
  } as const;
  const label = status === 'paid' ? 'Paid' : status === 'pending' ? 'Pending' : status === 'overdue' ? 'Overdue' : 'Draft';
  return <span className={`inline-block px-2 py-[5px] rounded-[20px] text-[9px] font-bold ${styles[status]}`}>{label}</span>;
}

function IncomeChart({
  series,
  showPrevious,
  currencyLabel,
}: {
  series: ChartPoint[];
  showPrevious: boolean;
  currencyLabel: string;
}) {
  const width = 600;
  const height = 160;
  const baseline = height - 12;
  const hasData = seriesHasValue(series);
  const labelStep = Math.max(1, Math.ceil(series.length / 7));
  if (!hasData) {
    return (
      <div className="h-[190px] grid place-items-center text-center px-6">
        <p className="text-xs text-[#98a6b0] m-0">
          No income in this period yet. Create an invoice and the chart will fill in from your records.
        </p>
      </div>
    );
  }
  const previousValues = series.map((point) => point.previous);
  const previousMax = Math.max(...series.map((point) => point.income), ...previousValues, 0);
  const shared = (values: number[]) =>
    values.map((value, index) => ({
      x: values.length <= 1 ? width / 2 : (index / (values.length - 1)) * width,
      y: previousMax <= 0 ? baseline : baseline - (value / previousMax) * (baseline - 12),
    }));
  const incomePoints = shared(series.map((point) => point.income));
  const previousPoints = shared(previousValues);
  const line = smoothLine(incomePoints);
  const fill = areaPath(incomePoints, width, baseline);
  const previousLine = smoothLine(previousPoints);
  return (
    <div>
      <div className="h-[190px] relative pt-2.5 pb-6">
        <svg className="h-[150px] w-full block" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={`Income chart in ${currencyLabel}`}>
          <defs>
            <linearGradient id="income-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#16a477" stopOpacity="0.2" />
              <stop offset="1" stopColor="#16a477" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g stroke="#edf1f3" strokeWidth="1">
            <path d="M0 20H600M0 60H600M0 100H600M0 140H600" />
          </g>
          {showPrevious && previousLine && (
            <path d={previousLine} fill="none" stroke="#cbd7df" strokeWidth="2" strokeLinecap="round" />
          )}
          <path d={fill} fill="url(#income-area)" />
          <path d={line} fill="none" stroke="#16a477" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <div className="flex justify-between text-[#9aa8b3] text-[10px] px-1">
          {series.map((point, index) => {
            const show = index % labelStep === 0 || index === series.length - 1;
            if (!show) return null;
            return <span key={`${point.label}-${index}`}>{point.label}</span>;
          })}
        </div>
      </div>
      <div className="flex gap-4 text-[10px] text-[#718096] mt-1">
        <span><i className="inline-block w-[7px] h-[7px] rounded-full mr-[5px] bg-[#16a477]" />Income</span>
        {showPrevious && (
          <span><i className="inline-block w-[7px] h-[7px] rounded-full mr-[5px] bg-[#cbd7df]" />Previous period</span>
        )}
      </div>
      <p className="text-[10px] text-[#98a6b0] mt-3 mb-0">Issued invoices, converted into {currencyLabel} where a rate is available.</p>
    </div>
  );
}

function formatPrettyDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  if (!match) return value || '';
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
