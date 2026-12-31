import type {Investment, InvestmentKind} from './types';
import {daysBetween, formatDateShort, parseLocalDate, todayISO} from './dates';
import {INVESTMENT_KINDS} from './types';
import type {CategorySlice} from './stats';

export const kindInfo = (kind: InvestmentKind) => INVESTMENT_KINDS.find(k => k.value === kind) ?? INVESTMENT_KINDS[INVESTMENT_KINDS.length - 1];

/** Profit or loss on one holding, in money and as a percentage of what was put in. */
export function returnOf(i: Pick<Investment, 'invested' | 'currentValue'>) {
  const gain = i.currentValue - i.invested;
  return {gain, percent: i.invested > 0 ? (gain / i.invested) * 100 : 0};
}

export function portfolioSummary(list: Investment[]) {
  const invested = list.reduce((s, i) => s + i.invested, 0);
  const value = list.reduce((s, i) => s + i.currentValue, 0);
  return {invested, value, ...returnOf({invested, currentValue: value}), count: list.length};
}

/** Where the money sits, by type of investment, biggest first. Feeds the donut. */
export function allocationByKind(list: Investment[]): CategorySlice[] {
  const totals = new Map<InvestmentKind, number>();
  let sum = 0;
  for (const i of list) {
    const v = Math.max(0, i.currentValue);
    totals.set(i.kind, (totals.get(i.kind) ?? 0) + v);
    sum += v;
  }
  return [...totals.entries()]
    .map(([kind, value]) => ({name: kindInfo(kind).label, value, percent: sum > 0 ? (value / sum) * 100 : 0}))
    .sort((a, b) => b.value - a.value);
}

/** '+12.4%' / '-3.0%' */
export const formatPercent = (n: number) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(1)}%`;

/** The same holding with a new value: stamps the update date and adds a history point, once per day. */
export function withValue(i: Investment, value: number, date: string): Investment {
  const history = i.history.filter(h => h.date !== date);
  return {...i, currentValue: value, updatedAt: date, history: [...history, {date, value, invested: i.invested}].sort((a, b) => a.date.localeCompare(b.date))};
}

/** '45 days', '8 months', '2.5 years' */
export function describeDuration(days: number): string {
  if (days < 60) return `${Math.max(0, days)} day${days === 1 ? '' : 's'}`;
  if (days < 730) return `${Math.round(days / 30.4)} months`;
  return `${(days / 365).toFixed(1)} years`;
}

/** Everything the detail view shows about one holding that is worked out rather than stored. */
export function holdingStats(i: Investment, portfolioValue: number) {
  const today = parseLocalDate(todayISO());
  const daysHeld = Math.max(0, daysBetween(parseLocalDate(i.startDate), today));
  const {gain, percent} = returnOf(i);
  // Rough yearly rate: treats everything as put in on the start date, so it is only a guide for SIPs
  const annualised = daysHeld >= 30 && i.invested > 0 && i.currentValue > 0 ? (Math.pow(i.currentValue / i.invested, 365 / daysHeld) - 1) * 100 : null;
  const unitCost = i.units && i.units > 0 ? i.invested / i.units : null;
  const unitValue = i.units && i.units > 0 ? i.currentValue / i.units : null;
  let maturity: {daysLeft: number; progress: number} | null = null;
  if (i.maturityDate) {
    const total = Math.max(1, daysBetween(parseLocalDate(i.startDate), parseLocalDate(i.maturityDate)));
    maturity = {daysLeft: daysBetween(today, parseLocalDate(i.maturityDate)), progress: Math.min(100, Math.max(0, (daysHeld / total) * 100))};
  }
  return {daysHeld, gain, percent, annualised, unitCost, unitValue, maturity, share: portfolioValue > 0 ? (i.currentValue / portfolioValue) * 100 : 0};
}

/** The value history ready for charts: value, what was invested, and the return at each point. */
export function historySeries(i: Investment) {
  const points = i.history.length > 0 ? i.history : [{date: i.updatedAt, value: i.currentValue, invested: i.invested}];
  return points.map(p => {
    const invested = p.invested ?? i.invested;
    return {label: formatDateShort(p.date), date: p.date, value: p.value, invested, returnPct: invested > 0 ? ((p.value - invested) / invested) * 100 : 0};
  });
}
