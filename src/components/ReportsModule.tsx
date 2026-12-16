import React, { useMemo, useState } from 'react';
import { useBusiness } from '../context/BusinessContext';
import { formatMoney } from '../utils/currencies';
import { localDateString, roundMoney, sumPaymentsForInvoice } from '../utils/billing';
import { countsTowardDebt, debtorsAging, outputVatForMonth } from '../utils/reports';

export const ReportsModule: React.FC = () => {
  const { invoices, payments } = useBusiness();
  const today = localDateString();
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

  return (
    <div className="flex flex-col gap-6 pb-8">
      <div>
        <h2 className="font-display text-4xl text-[#1c1915]">Reports</h2>
        <p className="mt-1 text-sm text-[#564f46]">
          Who still owes you, and the VAT on invoices issued this month. This is not a ZIMRA return.
        </p>
      </div>

      <section className="rounded-lg border border-[#e0d6c4] bg-[#fffdf8] p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="font-display text-2xl">Output VAT</h3>
          <label className="text-xs font-semibold text-[#564f46]">
            Month
            <input
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="mt-1 block rounded-md border border-[#e0d6c4] bg-[#f3efe6] px-3 py-2 text-sm text-[#1c1915]"
            />
          </label>
        </div>
        {vat.length === 0 ? (
          <p className="mt-4 text-sm text-[#564f46]">No VAT on invoices issued this month.</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {vat.map((line) => (
              <li key={line.currency} className="rounded-md bg-[#f3efe6] p-3">
                <p className="text-sm text-[#564f46]">{line.currency}</p>
                <p className="mt-1 font-display text-2xl">{formatMoney(line.tax, line.currency)}</p>
                <p className="text-xs text-[#564f46]">
                  {line.invoices} invoice{line.invoices === 1 ? '' : 's'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-[#e0d6c4] bg-[#fffdf8] p-5">
        <h3 className="font-display text-2xl">Who owes you, as of today</h3>
        {aging.length === 0 ? (
          <p className="mt-4 text-sm text-[#564f46]">No outstanding invoices.</p>
        ) : (
          aging.map((group) => (
            <div key={group.currency} className="mt-4">
              <p className="text-sm font-semibold text-[#564f46]">{group.currency}</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-4">
                {group.buckets.map((bucket) => (
                  <div key={bucket.id} className="rounded-md bg-[#f3efe6] p-3">
                    <p className="text-sm text-[#564f46]">{bucket.label}</p>
                    <p className="mt-1 font-display text-2xl">{formatMoney(bucket.total, group.currency)}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-[#564f46]">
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
                      <tr key={row.id} className="border-t border-[#e0d6c4]">
                        <td className="py-2 pr-3 font-mono text-xs">{row.number}</td>
                        <td className="py-2 pr-3">{row.clientName}</td>
                        <td className="py-2 pr-3">{row.dueDate}</td>
                        <td className="py-2 pr-3">{row.daysOverdue}</td>
                        <td className="py-2 text-right font-semibold">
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
