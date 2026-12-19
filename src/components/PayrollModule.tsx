import React, { useEffect, useState } from 'react';
import { useBusiness } from '../context/BusinessContext';
import { formatMoney } from '../utils/currencies';
import { estimatePayroll, type PayrollEstimate } from '../utils/payroll';
import { downloadPdf, type PdfDocumentInput } from '../utils/pdf-text';

interface Employee {
  id: string;
  name: string;
  role: string;
  salary: number;
  currency: 'USD' | 'ZWG';
}

const NOTICE =
  'Planning estimate only. Illustrative USD PAYE bands, 3% AIDS levy on that PAYE, and 4.5% NSSA on earnings up to US$700. Check the current ZIMRA tables before you pay anyone.';

function storageKey(uid: string) {
  return `payroll_${uid || 'local-user'}`;
}

function payslipPdf(employee: Employee, row: PayrollEstimate, period: string, businessName: string): PdfDocumentInput {
  const money = (amount: number) => formatMoney(amount, row.currency);
  return {
    title: 'Payslip',
    number: period,
    businessName: businessName || 'ZimInvoice',
    businessLines: ['Planning estimate. Not a ZIMRA filing.'],
    partyLabel: 'Employee',
    partyLines: [employee.name, employee.role].filter(Boolean),
    meta: [
      { label: 'Period', value: period },
      { label: 'Currency', value: row.currency === 'ZWG' ? 'ZiG (ZWG)' : 'US dollar' },
    ],
    totals: [
      { label: 'Gross', value: money(row.gross) },
      { label: 'PAYE', value: money(row.paye) },
      { label: 'AIDS levy', value: money(row.aidsLevy) },
      { label: 'NSSA', value: money(row.nssa) },
      { label: 'Net', value: money(row.net) },
    ],
    notes: NOTICE,
    disclaimer: 'Payslip estimate. Check current ZIMRA tables before paying staff.',
  };
}

export const PayrollModule: React.FC = () => {
  const { user, settings, quoteRate } = useBusiness();
  const uid = user?.uid || 'local-user';
  const quoted = quoteRate('ZWG')?.rate;
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [zigPerUsd, setZigPerUsd] = useState(quoted && quoted > 0 ? String(quoted) : '26.592');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [salary, setSalary] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'ZWG'>('USD');
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey(uid));
      setEmployees(saved ? (JSON.parse(saved) as Employee[]) : []);
    } catch {
      setEmployees([]);
    }
  }, [uid]);

  const persist = (next: Employee[]) => {
    setEmployees(next);
    localStorage.setItem(storageKey(uid), JSON.stringify(next));
  };

  const addEmployee = (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(salary);
    if (!name.trim()) {
      setError('Employee name is required.');
      return;
    }
    if (!Number.isFinite(amount) || amount < 0) {
      setError('Salary must be zero or greater.');
      return;
    }
    setError('');
    persist([
      ...employees,
      { id: `emp_${Date.now()}`, name: name.trim(), role: role.trim(), salary: amount, currency },
    ]);
    setName('');
    setRole('');
    setSalary('');
  };

  const rate = Number(zigPerUsd);

  return (
    <div className="flex flex-col gap-6 pb-8">
      <div>
        <h2 className="page-intro text-2xl font-bold tracking-tight text-[#10243a]">Payroll</h2>
        <p className="mt-1 max-w-2xl text-sm text-[#718096]">{NOTICE}</p>
      </div>

      <label className="text-xs font-semibold text-[#718096] max-w-xs">
        ZiG per 1 USD
        <input
          type="number"
          min={0}
          step="0.001"
          value={zigPerUsd}
          onChange={(event) => setZigPerUsd(event.target.value)}
          className="mt-1 block w-full rounded-md border border-[#e7edf1] bg-[#ffffff] px-3 py-2 text-sm"
        />
      </label>

      <form onSubmit={addEmployee} className="grid gap-3 rounded-lg border border-[#e7edf1] bg-[#ffffff] p-4 sm:grid-cols-5">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="rounded-md border border-[#e7edf1] bg-[#f4f7f8] px-3 py-2 text-sm" />
        <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Role" className="rounded-md border border-[#e7edf1] bg-[#f4f7f8] px-3 py-2 text-sm" />
        <input value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="Monthly salary" type="number" min={0} className="rounded-md border border-[#e7edf1] bg-[#f4f7f8] px-3 py-2 text-sm" />
        <select value={currency} onChange={(e) => setCurrency(e.target.value as 'USD' | 'ZWG')} className="rounded-md border border-[#e7edf1] bg-[#f4f7f8] px-3 py-2 text-sm">
          <option value="USD">USD</option>
          <option value="ZWG">ZiG (ZWG)</option>
        </select>
        <button type="submit" className="btn-primary">Add employee</button>
        {error && <p className="sm:col-span-5 text-xs text-[#d95b5b]">{error}</p>}
      </form>

      <div className="flex items-center justify-between gap-3">
        <button type="button" className="btn-secondary" onClick={() => setPeriod(shift(period, -1))}>Previous</button>
        <h3 className="font-display text-2xl">{period}</h3>
        <button type="button" className="btn-secondary" onClick={() => setPeriod(shift(period, 1))}>Next</button>
      </div>

      {employees.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[#e7edf1] bg-[#ffffff] px-5 py-12 text-center text-sm text-[#718096]">
          No staff yet. Add someone to see a payslip estimate.
        </p>
      ) : (
        <div className="grid gap-3">
          {employees.map((employee) => {
            const row = estimatePayroll({
              gross: employee.salary,
              currency: employee.currency,
              zigPerUsd: rate,
            });
            const money = (amount: number) => formatMoney(amount, row.currency);
            return (
              <article key={employee.id} className="rounded-lg border border-[#e7edf1] bg-[#ffffff] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">{employee.name}</h3>
                    <p className="text-sm text-[#718096]">{employee.role || 'Staff'} · {employee.currency === 'ZWG' ? 'ZiG' : 'USD'}</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() =>
                      void downloadPdf(
                        payslipPdf(employee, row, period, settings.businessName),
                        `payslip-${employee.name}-${period}.pdf`
                      )
                    }
                  >
                    Payslip PDF
                  </button>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
                  <Stat label="Gross" value={money(row.gross)} />
                  <Stat label="PAYE" value={money(row.paye)} />
                  <Stat label="AIDS levy" value={money(row.aidsLevy)} />
                  <Stat label="NSSA" value={money(row.nssa)} />
                  <Stat label="Net" value={money(row.net)} />
                </dl>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-[#f4f7f8] p-2">
      <dt className="text-[11px] uppercase text-[#718096]">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

function shift(period: string, delta: number) {
  const [year, month] = period.split('-').map((part) => Number(part));
  const date = new Date(year, (month || 1) - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
