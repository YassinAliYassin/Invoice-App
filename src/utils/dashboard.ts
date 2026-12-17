/**
 * Overview figures for a working period.
 * Income is invoices issued in the period, excluding drafts.
 * Amounts are converted into the business currency. A currency with no rate
 * is left out of the total and reported so ZWL is not mixed in as if it were USD.
 */

export type DashboardPeriod = 'month' | 'quarter' | 'year' | 'all';

export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue';

export interface DashboardInvoice {
  id: string;
  invoiceNumber: string;
  clientName: string;
  issueDate: string;
  dueDate: string;
  total: number;
  currency: string;
  status: InvoiceStatus;
}

export interface DashboardPayment {
  invoiceId: string;
  amount: number;
}

export interface DashboardExpense {
  date: string;
  amount: number;
  currency: string;
}

export type ConvertFn = (amount: number, from: string, to: string) => number | null;

export interface DateBounds {
  start: Date;
  end: Date;
}

export interface ChartPoint {
  label: string;
  income: number;
  previous: number;
}

export interface DashboardTotals {
  income: number;
  previousIncome: number;
  incomeChange: number | null;
  outstanding: number;
  outstandingCount: number;
  expenses: number;
  net: number;
  unconverted: string[];
}

export function localIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function periodBounds(period: DashboardPeriod, now: Date): DateBounds | null {
  if (period === 'all') return null;
  if (period === 'month') {
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
  }
  if (period === 'quarter') {
    const quarterStart = Math.floor(now.getMonth() / 3) * 3;
    return {
      start: new Date(now.getFullYear(), quarterStart, 1),
      end: endOfDay(new Date(now.getFullYear(), quarterStart + 3, 0)),
    };
  }
  return {
    start: new Date(now.getFullYear(), 0, 1),
    end: endOfDay(new Date(now.getFullYear(), 11, 31)),
  };
}

export function previousBounds(period: DashboardPeriod, now: Date): DateBounds | null {
  if (period === 'all') return null;
  if (period === 'month') {
    return {
      start: new Date(now.getFullYear(), now.getMonth() - 1, 1),
      end: endOfDay(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
  }
  if (period === 'quarter') {
    const quarterStart = Math.floor(now.getMonth() / 3) * 3;
    return {
      start: new Date(now.getFullYear(), quarterStart - 3, 1),
      end: endOfDay(new Date(now.getFullYear(), quarterStart, 0)),
    };
  }
  return {
    start: new Date(now.getFullYear() - 1, 0, 1),
    end: endOfDay(new Date(now.getFullYear() - 1, 11, 31)),
  };
}

export function inBounds(value: string, bounds: DateBounds | null): boolean {
  if (!bounds) return true;
  const date = parseIsoDate(value);
  if (!date) return false;
  return date >= startOfDay(bounds.start) && date <= bounds.end;
}

export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  if (!Number.isFinite(current)) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function periodPhrase(period: DashboardPeriod): string {
  switch (period) {
    case 'month':
      return 'this month';
    case 'quarter':
      return 'this quarter';
    case 'year':
      return 'this year';
    default:
      return 'all time';
  }
}

export function comparisonPhrase(period: DashboardPeriod): string | null {
  switch (period) {
    case 'month':
      return 'compared with last month';
    case 'quarter':
      return 'compared with last quarter';
    case 'year':
      return 'compared with last year';
    default:
      return null;
  }
}

export function displayStatus(
  invoice: Pick<DashboardInvoice, 'status' | 'dueDate'>,
  todayIso: string
): 'paid' | 'pending' | 'overdue' | 'draft' {
  if (invoice.status === 'paid') return 'paid';
  if (invoice.status === 'draft') return 'draft';
  if (invoice.status === 'overdue' || (invoice.dueDate && invoice.dueDate < todayIso)) return 'overdue';
  return 'pending';
}

function paidToward(invoiceId: string, payments: DashboardPayment[]): number {
  return payments.reduce((sum, payment) => {
    if (payment.invoiceId !== invoiceId) return sum;
    return sum + (Number.isFinite(payment.amount) ? payment.amount : 0);
  }, 0);
}

function converted(
  amount: number,
  currency: string,
  target: string,
  convert: ConvertFn,
  missed: Set<string>
): number {
  const from = (currency || target || 'USD').toUpperCase();
  const to = (target || 'USD').toUpperCase();
  if (!Number.isFinite(amount)) return 0;
  if (from === to) return amount;
  const next = convert(amount, from, to);
  if (next == null || !Number.isFinite(next)) {
    missed.add(from);
    return 0;
  }
  return next;
}

function incomeIn(
  invoices: DashboardInvoice[],
  bounds: DateBounds | null,
  target: string,
  convert: ConvertFn,
  missed: Set<string>
): number {
  return invoices.reduce((sum, invoice) => {
    if (invoice.status === 'draft') return sum;
    if (!inBounds(invoice.issueDate, bounds)) return sum;
    return sum + converted(invoice.total, invoice.currency, target, convert, missed);
  }, 0);
}

export function dashboardTotals(
  invoices: DashboardInvoice[],
  payments: DashboardPayment[],
  expenses: DashboardExpense[],
  period: DashboardPeriod,
  now: Date,
  targetCurrency: string,
  convert: ConvertFn
): DashboardTotals {
  const missed = new Set<string>();
  const current = periodBounds(period, now);
  const previous = previousBounds(period, now);
  const income = incomeIn(invoices, current, targetCurrency, convert, missed);
  const previousIncome = previous ? incomeIn(invoices, previous, targetCurrency, convert, missed) : 0;

  let outstanding = 0;
  let outstandingCount = 0;
  for (const invoice of invoices) {
    if (invoice.status === 'draft' || invoice.status === 'paid') continue;
    if (!inBounds(invoice.issueDate, current)) continue;
    const balance = Math.max(0, invoice.total - paidToward(invoice.id, payments));
    if (balance <= 0) continue;
    outstanding += converted(balance, invoice.currency, targetCurrency, convert, missed);
    outstandingCount += 1;
  }

  const expenseTotal = expenses.reduce((sum, expense) => {
    if (!inBounds(expense.date, current)) return sum;
    return sum + converted(expense.amount, expense.currency, targetCurrency, convert, missed);
  }, 0);

  return {
    income,
    previousIncome,
    incomeChange: previous ? percentChange(income, previousIncome) : null,
    outstanding,
    outstandingCount,
    expenses: expenseTotal,
    net: income - expenseTotal,
    unconverted: [...missed].sort(),
  };
}

function eachDay(start: Date, end: Date): Date[] {
  const days: Date[] = [];
  const cursor = startOfDay(start);
  const last = startOfDay(end);
  while (cursor <= last) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function monthStarts(start: Date, end: Date): Date[] {
  const months: Date[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const last = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cursor <= last) {
    months.push(new Date(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return months;
}

function shortDay(date: Date): string {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function shortMonth(date: Date): string {
  return date.toLocaleDateString('en-GB', { month: 'short' });
}

function sumIssuedOn(
  invoices: DashboardInvoice[],
  matches: (issue: Date) => boolean,
  target: string,
  convert: ConvertFn
): number {
  const missed = new Set<string>();
  return invoices.reduce((sum, invoice) => {
    if (invoice.status === 'draft') return sum;
    const issued = parseIsoDate(invoice.issueDate);
    if (!issued || !matches(issued)) return sum;
    return sum + converted(invoice.total, invoice.currency, target, convert, missed);
  }, 0);
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function incomeSeries(
  invoices: DashboardInvoice[],
  period: DashboardPeriod,
  now: Date,
  targetCurrency: string,
  convert: ConvertFn
): ChartPoint[] {
  const current = periodBounds(period, now);
  const previous = previousBounds(period, now);

  if (period === 'year' || period === 'all') {
    const span = period === 'year' && current
      ? monthStarts(current.start, current.end)
      : recentMonths(invoices, now);
    return span.map((monthStart, index) => ({
      label: shortMonth(monthStart),
      income: sumIssuedOn(
        invoices,
        (issued) => issued.getFullYear() === monthStart.getFullYear() && issued.getMonth() === monthStart.getMonth(),
        targetCurrency,
        convert
      ),
      previous: previous
        ? sumIssuedOn(
            invoices,
            (issued) => {
              const prevMonth = new Date(previous.start.getFullYear(), previous.start.getMonth() + index, 1);
              return issued.getFullYear() === prevMonth.getFullYear() && issued.getMonth() === prevMonth.getMonth();
            },
            targetCurrency,
            convert
          )
        : 0,
    }));
  }

  const days = current ? eachDay(current.start, current.end) : [];
  const previousDays = previous ? eachDay(previous.start, previous.end) : [];
  if (period === 'quarter') {
    const weeks: Date[][] = [];
    for (let index = 0; index < days.length; index += 7) weeks.push(days.slice(index, index + 7));
    const previousWeeks: Date[][] = [];
    for (let index = 0; index < previousDays.length; index += 7) {
      previousWeeks.push(previousDays.slice(index, index + 7));
    }
    return weeks.map((week, index) => ({
      label: shortDay(week[0]),
      income: sumIssuedOn(invoices, (issued) => week.some((day) => sameDay(day, issued)), targetCurrency, convert),
      previous: sumIssuedOn(
        invoices,
        (issued) => (previousWeeks[index] || []).some((day) => sameDay(day, issued)),
        targetCurrency,
        convert
      ),
    }));
  }

  return days.map((day, index) => ({
    label: shortDay(day),
    income: sumIssuedOn(invoices, (issued) => sameDay(issued, day), targetCurrency, convert),
    previous: previousDays[index]
      ? sumIssuedOn(invoices, (issued) => sameDay(issued, previousDays[index]), targetCurrency, convert)
      : 0,
  }));
}

function recentMonths(invoices: DashboardInvoice[], now: Date): Date[] {
  let earliest: Date | null = null;
  for (const invoice of invoices) {
    if (invoice.status === 'draft') continue;
    const issued = parseIsoDate(invoice.issueDate);
    if (!issued) continue;
    if (!earliest || issued < earliest) earliest = issued;
  }
  const end = new Date(now.getFullYear(), now.getMonth(), 1);
  const start = earliest
    ? new Date(earliest.getFullYear(), earliest.getMonth(), 1)
    : new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const months = monthStarts(start, end);
  return months.length > 12 ? months.slice(months.length - 12) : months;
}

export function recentInvoices(
  invoices: DashboardInvoice[],
  period: DashboardPeriod,
  now: Date,
  limit = 6
): DashboardInvoice[] {
  const bounds = periodBounds(period, now);
  return [...invoices]
    .filter((invoice) => inBounds(invoice.issueDate, bounds))
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.invoiceNumber.localeCompare(a.invoiceNumber))
    .slice(0, limit);
}

export interface ChartCoord {
  x: number;
  y: number;
}

export function chartCoords(values: number[], width: number, height: number): ChartCoord[] {
  const max = Math.max(0, ...values);
  const top = 12;
  const bottom = height - 12;
  const span = Math.max(bottom - top, 1);
  return values.map((value, index) => ({
    x: values.length <= 1 ? width / 2 : (index / (values.length - 1)) * width,
    y: max <= 0 ? bottom : bottom - (value / max) * span,
  }));
}

/**
 * Smooth cubic that does not bow past the data.
 * A plain bezier through a quiet month and one invoice spikes below the axis.
 */
export function smoothLine(points: ChartCoord[]): string {
  if (points.length === 0) return '';
  const fmt = (n: number) => n.toFixed(2);
  if (points.length === 1) return `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  const slopes: number[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const dx = points[index + 1].x - points[index].x || 1;
    slopes.push((points[index + 1].y - points[index].y) / dx);
  }
  const tangent = points.map((_, index) => {
    if (index === 0) return slopes[0];
    if (index === points.length - 1) return slopes[slopes.length - 1];
    if (slopes[index - 1] * slopes[index] <= 0) return 0;
    return (slopes[index - 1] + slopes[index]) / 2;
  });
  for (let index = 0; index < slopes.length; index += 1) {
    if (Math.abs(slopes[index]) < 1e-6) {
      tangent[index] = 0;
      tangent[index + 1] = 0;
      continue;
    }
    const alpha = tangent[index] / slopes[index];
    const beta = tangent[index + 1] / slopes[index];
    const sum = alpha * alpha + beta * beta;
    if (sum > 9) {
      const scale = 3 / Math.sqrt(sum);
      tangent[index] = scale * alpha * slopes[index];
      tangent[index + 1] = scale * beta * slopes[index];
    }
  }
  let path = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    const span = end.x - start.x;
    const cp1y = start.y + (tangent[index] * span) / 3;
    const cp2y = end.y - (tangent[index + 1] * span) / 3;
    path += ` C ${fmt(start.x + span / 3)} ${fmt(cp1y)}, ${fmt(end.x - span / 3)} ${fmt(cp2y)}, ${fmt(end.x)} ${fmt(end.y)}`;
  }
  return path;
}

export function areaPath(points: ChartCoord[], width: number, baseline: number): string {
  const line = smoothLine(points);
  if (!line) return '';
  const end = points[points.length - 1];
  const start = points[0];
  return `${line} L ${end.x.toFixed(2)} ${baseline.toFixed(2)} L ${start.x.toFixed(2)} ${baseline.toFixed(2)} Z`;
}

export function seriesHasValue(points: ChartPoint[]): boolean {
  return points.some((point) => point.income > 0 || point.previous > 0);
}
