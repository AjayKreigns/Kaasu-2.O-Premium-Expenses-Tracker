import type {Budgets, Transaction} from './types';
import {budgetRows, calculateTotals} from './stats';
import {daysBetween, parseLocalDate, toLocalISO} from './dates';
import {formatMoney} from './format';

export type Cadence = 'weekly' | 'monthly' | 'yearly';

export interface Subscription {
  key: string;
  name: string;
  category: string;
  amount: number;
  cadence: Cadence;
  count: number;
  lastDate: string;
  nextDate: string;
  monthlyCost: number;
  yearlyCost: number;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const CADENCES: {cadence: Cadence; min: number; max: number; days: number; perMonth: number}[] = [
  {cadence: 'weekly', min: 6, max: 8, days: 7, perMonth: 52 / 12},
  {cadence: 'monthly', min: 26, max: 35, days: 30, perMonth: 1},
  {cadence: 'yearly', min: 350, max: 380, days: 365, perMonth: 1 / 12},
];

/**
 * Find expenses that repeat on a schedule (same name, similar amount, steady gap) even if the user
 * never marked them recurring: streaming, rent, gym, insurance. Needs at least 3 charges.
 */
export function detectSubscriptions(expenses: Transaction[], now = new Date()): Subscription[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of expenses) {
    if (t.type !== 'expense') continue;
    const key = t.desc.toLowerCase().replace(/[0-9]+/g, '').replace(/[^a-z\u0900-\u0dff ]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!key || key === 'n a' || key === 'na') continue;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(t);
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const found: Subscription[] = [];
  groups.forEach((list, key) => {
    if (list.length < 3) return;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    // One charge per day counts once (a recurring anchor and its copy can land on the same date)
    const uniq = sorted.filter((t, i) => i === 0 || t.date !== sorted[i - 1].date);
    if (uniq.length < 3) return;
    const gaps = uniq.slice(1).map((t, i) => daysBetween(parseLocalDate(uniq[i].date), parseLocalDate(t.date)));
    const med = median(gaps);
    const spec = CADENCES.find(c => med >= c.min && med <= c.max);
    if (!spec) return;
    const steady = gaps.filter(g => g >= spec.min - 2 && g <= spec.max + 3).length / gaps.length;
    const amt = median(uniq.map(t => Number(t.amount)));
    const similar = uniq.filter(t => Math.abs(Number(t.amount) - amt) <= amt * 0.15).length / uniq.length;
    if (steady < 0.7 || similar < 0.7) return;

    const last = uniq[uniq.length - 1];
    const next = parseLocalDate(last.date);
    next.setDate(next.getDate() + Math.round(med));
    // Stopped long ago: probably cancelled
    if (daysBetween(parseLocalDate(last.date), today) > med * 2.2) return;

    found.push({
      key,
      name: last.desc,
      category: last.category,
      amount: Number(last.amount),
      cadence: spec.cadence,
      count: uniq.length,
      lastDate: last.date,
      nextDate: toLocalISO(next),
      monthlyCost: Number(last.amount) * spec.perMonth,
      yearlyCost: Number(last.amount) * spec.perMonth * 12,
    });
  });
  return found.sort((a, b) => b.monthlyCost - a.monthlyCost);
}

export interface Insight {
  id: string;
  tone: 'good' | 'warn' | 'info';
  title: string;
  body: string;
}

export function buildInsights(expenses: Transaction[], budgets: Budgets, categoryNames: string[], now = new Date()): Insight[] {
  const out: Insight[] = [];
  const day = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const curStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevSameEnd = new Date(prevStart.getFullYear(), prevStart.getMonth(), Math.min(day, new Date(prevStart.getFullYear(), prevStart.getMonth() + 1, 0).getDate()), 23, 59, 59, 999);

  const cur = expenses.filter(t => parseLocalDate(t.date) >= curStart);
  const prevSame = expenses.filter(t => {
    const d = parseLocalDate(t.date);
    return d >= prevStart && d <= prevSameEnd;
  });
  const curTotals = calculateTotals(cur);
  const prevTotals = calculateTotals(prevSame);

  if (prevTotals.totalExpense > 0 && curTotals.totalExpense > 0) {
    const diff = curTotals.totalExpense - prevTotals.totalExpense;
    const pct = Math.round((Math.abs(diff) / prevTotals.totalExpense) * 100);
    if (pct >= 5) {
      out.push({
        id: 'pace',
        tone: diff > 0 ? 'warn' : 'good',
        title: diff > 0 ? `Spending ${pct}% higher than this time last month` : `Spending ${pct}% lower than this time last month`,
        body: `${formatMoney(curTotals.totalExpense)} so far, against ${formatMoney(prevTotals.totalExpense)} by day ${day} last month.`,
      });
    }
  }

  if (day >= 5 && curTotals.totalExpense > 0) {
    const projected = Math.round((curTotals.totalExpense / day) * daysInMonth);
    out.push({
      id: 'projection',
      tone: 'info',
      title: `On track to spend about ${formatMoney(projected)} this month`,
      body: `You spend ${formatMoney(Math.round(curTotals.totalExpense / day))} a day on average so far.`,
    });
  }

  // Category that grew the most
  const sumBy = (list: Transaction[]) => {
    const m = new Map<string, number>();
    list.forEach(t => t.type === 'expense' && m.set(t.category, (m.get(t.category) ?? 0) + Number(t.amount)));
    return m;
  };
  const a = sumBy(cur);
  const b = sumBy(prevSame);
  let top: {name: string; delta: number} | null = null;
  a.forEach((v, k) => {
    const delta = v - (b.get(k) ?? 0);
    if (delta > 0 && (!top || delta > top.delta)) top = {name: k, delta};
  });
  const grown = top as {name: string; delta: number} | null;
  if (grown && grown.delta >= Math.max(500, curTotals.totalExpense * 0.1)) {
    out.push({id: 'category', tone: 'warn', title: `${grown.name} is your fastest-growing category`, body: `${formatMoney(grown.delta)} more than at this point last month.`});
  }

  const over = budgetRows(expenses, budgets, categoryNames, false)
    .filter(r => r.limit > 0 && r.percent >= 80)
    .sort((x, y) => y.percent - x.percent);
  if (over.length) {
    const r = over[0];
    out.push({
      id: 'budget',
      tone: r.percent >= 100 ? 'warn' : 'info',
      title: r.percent >= 100 ? `${r.category} is over budget` : `${r.category} budget is ${Math.round(r.percent)}% used`,
      body: r.percent >= 100 ? `${formatMoney(r.spent - r.adjustedLimit)} over the ${formatMoney(r.adjustedLimit)} limit.` : `${formatMoney(r.remaining)} left for the rest of the month.`,
    });
  }

  if (curTotals.totalIncome > 0) {
    const rate = Math.round(((curTotals.totalIncome - curTotals.totalExpense) / curTotals.totalIncome) * 100);
    out.push({
      id: 'savings',
      tone: rate >= 20 ? 'good' : rate < 0 ? 'warn' : 'info',
      title: rate < 0 ? 'Spending is above income this month' : `You are saving ${rate}% of your income`,
      body: rate >= 20 ? 'That is above the 20% many planners suggest.' : rate < 0 ? 'Check recent large expenses.' : 'Aim for 20% or more if you can.',
    });
  }

  const biggest = cur.filter(t => t.type === 'expense').sort((x, y) => Number(y.amount) - Number(x.amount))[0];
  if (biggest) out.push({id: 'biggest', tone: 'info', title: `Biggest expense: ${biggest.desc}`, body: `${formatMoney(biggest.amount)} in ${biggest.category} this month.`});

  return out;
}
