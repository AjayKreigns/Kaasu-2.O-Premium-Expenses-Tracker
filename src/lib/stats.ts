import type {Account, Budgets, DateRange, Transaction} from './types';
import {
  DAY_MS,
  daysBetween,
  filterByRange,
  formatDateShort,
  parseLocalDate,
  rangeBounds,
  toLocalISO,
} from './dates';

export function calculateTotals(data: Transaction[]) {
  let totalIncome = 0;
  let totalExpense = 0;
  for (const t of data) {
    if (t.type === 'transfer') continue;
    if (t.type === 'income') totalIncome += Number(t.amount);
    else totalExpense += Number(t.amount);
  }
  return {totalIncome, totalExpense, balance: totalIncome - totalExpense};
}

export interface CategorySlice {
  name: string;
  value: number;
  percent: number;
}

export function expenseByCategory(data: Transaction[]): CategorySlice[] {
  const totals: Record<string, number> = {};
  let sum = 0;
  for (const t of data) {
    if (t.type !== 'expense') continue;
    const v = Number(t.amount) || 0;
    totals[t.category] = (totals[t.category] || 0) + v;
    sum += v;
  }
  return Object.entries(totals)
    .map(([name, value]) => ({name, value, percent: sum > 0 ? (value / sum) * 100 : 0}))
    .sort((a, b) => b.value - a.value);
}

export interface TrendPoint {
  key: string;
  label: string;
  income: number;
  expense: number;
  net: number;
  /** Running net (income - expense) from the start of the range */
  cumulative: number;
}

/** Daily income/expense buckets for the chosen range (keyed by ISO date, so years never collide). */
export function dailyTrend(data: Transaction[], range: DateRange, now = new Date()): TrendPoint[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let start = new Date(today);
  let end = new Date(today);
  const bounds = rangeBounds(range, now);

  if (range.key === 'all') {
    const oldest = data.reduce<string | null>((min, t) => (min === null || t.date < min ? t.date : min), null);
    start = oldest ? parseLocalDate(oldest) : new Date(today.getTime() - 29 * DAY_MS);
  } else if (bounds) {
    start = parseLocalDate(toLocalISO(bounds.start));
    end = parseLocalDate(toLocalISO(bounds.end));
  }

  let days = Math.max(1, daysBetween(start, end) + 1);
  // Keep open-ended ranges readable: only the most recent year
  if (days > 366 && range.key !== 'custom') {
    days = 366;
    start = new Date(end);
    start.setDate(end.getDate() - 365);
  }

  const buckets = new Map<string, TrendPoint>();
  const withYear = days > 365;
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const key = toLocalISO(d);
    const label = withYear
      ? d.toLocaleDateString('en-GB', {day: '2-digit', month: 'short', year: '2-digit'})
      : formatDateShort(d);
    buckets.set(key, {key, label, income: 0, expense: 0, net: 0, cumulative: 0});
  }
  for (const t of data) {
    const b = buckets.get(toLocalISO(parseLocalDate(t.date)));
    if (!b || t.type === 'transfer') continue;
    if (t.type === 'income') b.income += Number(t.amount);
    else b.expense += Number(t.amount);
  }
  let running = 0;
  buckets.forEach(b => {
    b.net = b.income - b.expense;
    running += b.net;
    b.cumulative = running;
  });
  return [...buckets.values()];
}

/** Number of days the range actually covers (inclusive), used for "average per day". */
export function rangeDays(data: Transaction[], range: DateRange, now = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range.key === 'current_month') return today.getDate();
  if (range.key === 'custom' && range.start && range.end) {
    return Math.max(1, daysBetween(parseLocalDate(range.start), parseLocalDate(range.end)) + 1);
  }
  if (range.key === 'all') {
    const oldest = data.reduce<string>((min, t) => (t.date < min ? t.date : min), toLocalISO(today));
    return Math.max(1, daysBetween(parseLocalDate(oldest), today) + 1);
  }
  return parseInt(range.key, 10) || 30;
}

export function reportKpis(allData: Transaction[], range: DateRange) {
  const data = filterByRange(allData, range);
  const {totalIncome, totalExpense, balance} = calculateTotals(data);
  const savingsRate = totalIncome > 0 ? Math.max(((totalIncome - totalExpense) / totalIncome) * 100, 0) : 0;
  const cats = expenseByCategory(data);
  const days = rangeDays(data, range);
  return {
    data,
    totalIncome,
    totalExpense,
    balance,
    savingsRate,
    topCategory: cats[0]?.name ?? null,
    avgDaily: Math.round(totalExpense / days),
    days,
    categories: cats,
  };
}

/** This month vs last month savings (independent of any dashboard filter). */
export function monthlyComparison(data: Transaction[], now = new Date()) {
  const curStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  const prev = data.filter(t => {
    const d = parseLocalDate(t.date);
    return d >= prevStart && d <= prevEnd;
  });
  const cur = data.filter(t => parseLocalDate(t.date) >= curStart);
  const p = calculateTotals(prev);
  const c = calculateTotals(cur);
  return {
    hasPrevious: prev.length > 0,
    prevSavings: p.totalIncome - p.totalExpense,
    curSavings: c.totalIncome - c.totalExpense,
    diff: c.totalIncome - c.totalExpense - (p.totalIncome - p.totalExpense),
  };
}

export interface BudgetRow {
  category: string;
  limit: number;
  rollover: number;
  adjustedLimit: number;
  spent: number;
  remaining: number;
  percent: number;
  dailySafe: number | null;
}

export function budgetRows(expenses: Transaction[], budgets: Budgets, categories: string[], rolloverEnabled: boolean, now = new Date()): BudgetRow[] {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const spentBy: Record<string, number> = {};
  categories.forEach(c => (spentBy[c] = 0));
  for (const t of expenses) {
    if (t.type !== 'expense') continue;
    if (parseLocalDate(t.date) < monthStart) continue;
    if (spentBy[t.category] !== undefined) spentBy[t.category] += Number(t.amount);
  }

  const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;

  return categories.map(category => {
    const limit = budgets[category] || 0;
    const spent = spentBy[category] || 0;
    let rollover = 0;

    if (rolloverEnabled && limit > 0) {
      let allTime = 0;
      let first = new Date(now);
      for (const t of expenses) {
        if (t.type === 'expense' && t.category === category) {
          allTime += Number(t.amount);
          const d = parseLocalDate(t.date);
          if (d < first) first = d;
        }
      }
      let months = (now.getFullYear() - first.getFullYear()) * 12 - first.getMonth() + now.getMonth();
      months = Math.max(1, months + 1);
      rollover = Math.max(0, limit * months - allTime - limit);
    }

    const adjustedLimit = limit + rollover;
    const remaining = adjustedLimit - spent;
    const percent = adjustedLimit > 0 ? (spent / adjustedLimit) * 100 : spent > 0 ? 100 : 0;
    return {
      category,
      limit,
      rollover,
      adjustedLimit,
      spent,
      remaining,
      percent,
      dailySafe: adjustedLimit > 0 && remaining > 0 ? Math.floor(remaining / daysLeft) : null,
    };
  });
}

export interface MonthPoint {
  key: string;
  label: string;
  income: number;
  expense: number;
  savings: number;
}

/** Income vs expense for each of the last `months` calendar months (including this one). */
export function monthlySeries(data: Transaction[], months = 6, now = new Date()): MonthPoint[] {
  const points: MonthPoint[] = [];
  const index = new Map<string, MonthPoint>();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const p = {key, label: d.toLocaleDateString('en-GB', {month: 'short', year: '2-digit'}), income: 0, expense: 0, savings: 0};
    points.push(p);
    index.set(key, p);
  }
  for (const t of data) {
    const p = index.get(t.date.slice(0, 7));
    if (!p || t.type === 'transfer') continue;
    if (t.type === 'income') p.income += Number(t.amount);
    else p.expense += Number(t.amount);
  }
  points.forEach(p => (p.savings = p.income - p.expense));
  return points;
}

/** Current balance of every account: opening balance + income - expense +/- transfers. */
export function accountBalances(accounts: Account[], transactions: Transaction[]): Map<number, number> {
  const bal = new Map<number, number>();
  accounts.forEach(a => a.id != null && bal.set(a.id, Number(a.openingBalance) || 0));
  const add = (id: number | undefined, delta: number) => {
    if (id != null && bal.has(id)) bal.set(id, (bal.get(id) ?? 0) + delta);
  };
  for (const t of transactions) {
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') add(t.accountId, amt);
    else if (t.type === 'expense') add(t.accountId, -amt);
    else {
      add(t.accountId, -amt);
      add(t.toAccountId, amt);
    }
  }
  return bal;
}

export interface NetWorthPoint {
  key: string;
  label: string;
  value: number;
}

/** Total balance across accounts at the end of each of the last `months` months. */
export function netWorthSeries(accounts: Account[], transactions: Transaction[], months = 12, now = new Date()): NetWorthPoint[] {
  const openings = accounts.reduce((s, a) => s + (Number(a.openingBalance) || 0), 0);
  const points: NetWorthPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);
    const endISO = toLocalISO(i === 0 ? now : end);
    let sum = openings;
    for (const t of transactions) {
      if (t.type === 'transfer' || t.date > endISO) continue;
      sum += t.type === 'income' ? Number(t.amount) : -Number(t.amount);
    }
    points.push({key: endISO, label: end.toLocaleDateString('en-GB', {month: 'short', year: '2-digit'}), value: sum});
  }
  return points;
}
