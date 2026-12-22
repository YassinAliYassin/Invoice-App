import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import { useNav } from '../context/NavContext';
import { useExpenses } from './useExpenses';
import { formatMoney } from '../utils/currencies';
import { downloadCsv } from '../utils/export';
import { localDateString, roundMoney, sumPaymentsForInvoice } from '../utils/billing';
import {
  countsTowardDebt,
  debtorsAging,
  outputVatForMonth,
  profitAndLossForMonth,
} from '../utils/reports';

export const ReportsModule: React.FC = () => {
  const { user, invoices, payments, settings, convertCurrency } = useBusiness();
  const { openInvoice } = useNav();
  const expenses = useExpenses(user?.uid || 'local-user');
  const today = localDateString();
  const currency = settings.defaultCurrency || 'USD';
  const [month, setMonth] = useState(today.slice(0, 7));

  const aging = useMemo(() => {
    const rows = invoices
      .filter((invoice) => countsTowardDebt(invoice.status))
      .map((invoice) => ({
        id: invoice.id,
        number: invoice.invoiceNumber,
        clientName: invoice.clientName,
        currency: invoice.currency,
        dueDate: invoice.dueDate,
        balance: roundMoney(invoice.total - sumPaymentsForInvoice(payments, invoice.id)),
      }));
    return debtorsAging(rows, today);
  }, [invoices, payments, today]);

  const vat = useMemo(() => outputVatForMonth(invoices, month), [invoices, month]);

  const pnl = useMemo(
    () =>
      profitAndLossForMonth({
        invoices,
        expenses,
        month,
        targetCurrency: currency,
        convert: convertCurrency,
      }),
    [invoices, expenses, month, currency, convertCurrency]
  );

  const exportVatCsv = () => {
    downloadCsv(
      `output-vat-${month}.csv`,
      ['Month', 'Currency', 'Invoices', 'Output VAT'],
      vat.map((line) => [month, line.currency, line.invoices, line.tax])
    );
  };

  const exportAgingCsv = () => {
    const csvRows: (string | number)[][] = [];
    for (const group of aging) {
      for (const row of group.rows) {
        csvRows.push([
          group.currency,
          row.number,
          row.clientName,
          row.dueDate,
          row.daysOverdue,
          row.balance,
        ]);
      }
    }
    downloadCsv(
      `debtors-aging-${today}.csv`,
      ['Currency', 'Invoice', 'Client', 'Due Date', 'Days Overdue', 'Balance'],
      csvRows
    );
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="page-intro text-2xl font-bold tracking-tight text-[#10243a]">Reports</h2>
          <p className="mt-1 text-sm text-[#718096]">
            Monthly Profit &amp; Loss, output VAT, and who still owes you. This is not a ZIMRA return.
          </p>
        </div>
        <label className="text-xs font-semibold text-[#718096]">
          Month
          <input
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className="mt-1 block rounded-md border border-[#e7edf1] bg-white px-3 py-2 text-sm text-[#172b3d]"
          />
        </label>
      </div>

      <section className="rounded-lg border border-[#e7edf1] bg-[#ffffff] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-display text-2xl m-0">Profit &amp; Loss ({month})</h3>
            <p className="mt-1 mb-0 text-xs text-[#718096]">
              Issued invoices less recorded expenses, converted into {currency}.
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-md bg-[#f4f7f8] p-3">
            <p className="text-sm text-[#718096] m-0">Income</p>
            <p className="mt-1 mb-0 font-display text-2xl tabular-nums">{formatMoney(pnl.income, currency)}</p>
            <p className="text-xs text-[#718096] m-0">
              {pnl.invoiceCount} invoice{pnl.invoiceCount === 1 ? '' : 's'}
            </p>
          </div>
          <div className="rounded-md bg-[#f4f7f8] p-3">
            <p className="text-sm text-[#718096] m-0">Expenses</p>
            <p className="mt-1 mb-0 font-display text-2xl tabular-nums">{formatMoney(pnl.expenses, currency)}</p>
            <p className="text-xs text-[#718096] m-0">
              {pnl.expenseCount} expense{pnl.expenseCount === 1 ? '' : 's'}
            </p>
          </div>
          <div className={`rounded-md p-3 ${pnl.net >= 0 ? 'bg-[#e9f8f2]' : 'bg-[#ffeded]'}`}>
            <p className={`text-sm m-0 ${pnl.net >= 0 ? 'text-[#0e805d]' : 'text-[#b34545]'}`}>
              Net {pnl.net >= 0 ? 'profit' : 'loss'}
            </p>
            <p
              className={`mt-1 mb-0 font-display text-2xl tabular-nums ${
                pnl.net >= 0 ? 'text-[#0e805d]' : 'text-[#b34545]'
              }`}
            >
              {formatMoney(pnl.net, currency)}
            </p>
          </div>
        </div>
        {pnl.unconverted.length > 0 && (
          <p className="mt-3 mb-0 text-xs text-[#9a6a08]">
            {pnl.unconverted.join(', ')} has no exchange rate, so those amounts are left out. Add a manual rate in Settings.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-[#e7edf1] bg-[#ffffff] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-2xl m-0">Output VAT ({month})</h3>
          <button
            type="button"
            onClick={exportVatCsv}
            disabled={vat.length === 0}
            className="min-h-9 rounded-md border border-[#e7edf1] bg-white px-3 py-1.5 text-xs font-bold text-[#435567] hover:bg-[#f4f7f8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
        {vat.length === 0 ? (
          <p className="mt-4 text-sm text-[#718096]">No VAT on invoices issued this month.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {vat.map((line) => (
              <li key={line.currency} className="rounded-md bg-[#f4f7f8] p-3">
                <p className="text-sm text-[#718096]">{line.currency}</p>
                <p className="mt-1 font-display text-2xl tabular-nums">{formatMoney(line.tax, line.currency)}</p>
                <p className="text-xs text-[#718096]">
                  {line.invoices} invoice{line.invoices === 1 ? '' : 's'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-[#e7edf1] bg-[#ffffff] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-2xl m-0">Who owes you, as of today</h3>
          <button
            type="button"
            onClick={exportAgingCsv}
            disabled={aging.length === 0}
            className="min-h-9 rounded-md border border-[#e7edf1] bg-white px-3 py-1.5 text-xs font-bold text-[#435567] hover:bg-[#f4f7f8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
        {aging.length === 0 ? (
          <p className="mt-4 text-sm text-[#718096]">No outstanding invoices.</p>
        ) : (
          aging.map((group) => (
            <div key={group.currency} className="mt-4">
              <p className="text-sm font-semibold text-[#718096]">{group.currency}</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-4">
                {group.buckets.map((bucket) => (
                  <div key={bucket.id} className="rounded-md bg-[#f4f7f8] p-3">
                    <p className="text-sm text-[#718096]">{bucket.label}</p>
                    <p className="mt-1 font-display text-2xl tabular-nums">{formatMoney(bucket.total, group.currency)}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-[#718096]">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Invoice</th>
                      <th className="py-2 pr-3 font-semibold">Client</th>
                      <th className="py-2 pr-3 font-semibold">Due</th>
                      <th className="py-2 pr-3 font-semibold">Days</th>
                      <th className="py-2 font-semibold text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.rows.map((row) => (
                      <tr key={row.id} className="border-t border-[#e7edf1]">
                        <td className="py-2 pr-3 font-mono text-xs">
                          <button
                            type="button"
                            onClick={() => openInvoice(row.id)}
                            className="bg-transparent border-0 p-0 font-mono text-xs font-bold text-[#0e805d] hover:underline cursor-pointer"
                          >
                            {row.number}
                          </button>
                        </td>
                        <td className="py-2 pr-3">{row.clientName}</td>
                        <td className="py-2 pr-3 tabular-nums">{row.dueDate}</td>
                        <td className="py-2 pr-3 tabular-nums">{row.daysOverdue}</td>
                        <td className="py-2 text-right font-semibold tabular-nums">
                          {formatMoney(row.balance, group.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
};
