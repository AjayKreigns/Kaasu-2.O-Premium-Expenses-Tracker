import type {Account, FlowType} from './types';
import {toLocalISO} from './dates';

export interface QuickEntry {
  type: FlowType;
  amount: number;
  desc: string;
  date: string;
  accountId?: number;
  /** The text named an account that could mean more than one; ask instead of guessing */
  ambiguousAccount?: boolean;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const INCOME_WORDS = /\b(salary|received|credited|income|refund|refunded|bonus|freelance|cashback|interest|dividend|earned|got paid|payout|reimbursement)\b/i;
const FILLER = new Set(['on', 'via', 'using', 'from', 'by', 'paid', 'pay', 'for', 'to', 'at', 'spent', 'bought', 'with', 'in', 'of', 'the', 'a', 'my', 'got', 'received', 'rs', 'inr']);

const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Find and cut a date phrase out of the text. */
function takeDate(text: string, today: Date): {date?: string; rest: string} {
  const cut = (re: RegExp, make: (m: RegExpExecArray) => Date | undefined) => {
    const m = re.exec(text);
    if (!m) return undefined;
    const d = make(m);
    return d ? {date: toLocalISO(d), rest: text.replace(m[0], ' ')} : undefined;
  };
  const monthIdx = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase());
  const withYear = (dd: number, mo: number, y?: string) => {
    let year = y ? (+y < 100 ? 2000 + +y : +y) : today.getFullYear();
    let d = new Date(year, mo, dd);
    if (!y && d > today) d = new Date(year - 1, mo, dd); // "12 dec" typed in January means last December
    return d.getMonth() === mo ? d : undefined;
  };

  return (
    cut(/\bday before yesterday\b/i, () => addDays(today, -2)) ??
    cut(/\b(?:yesterday|yday)\b/i, () => addDays(today, -1)) ??
    cut(/\btoday\b/i, () => today) ??
    cut(/\b(\d{1,3})\s+days?\s+ago\b/i, m => addDays(today, -Number(m[1]))) ??
    cut(/\b(?:last|on)\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i, m => {
      const target = WEEKDAYS.indexOf(m[1].toLowerCase());
      const back = (today.getDay() - target + 7) % 7 || 7;
      return addDays(today, -back);
    }) ??
    cut(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{2,4}))?\b/i, m => withYear(+m[1], monthIdx(m[2]), m[3])) ??
    cut(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i, m => withYear(+m[2], monthIdx(m[1]), m[3])) ??
    cut(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/, m => withYear(+m[1], +m[2] - 1, m[3])) ?? {rest: text}
  );
}

/**
 * Turn a line typed the way you would say it into an entry:
 * "coffee 150", "swiggy 450 yesterday", "salary 85k", "uber 230 on 12 dec hdfc", "+5000 freelance".
 * Returns null when there is no amount. Category is left to the categoriser.
 */
export function parseQuickEntry(input: string, accounts: Account[], now = new Date()): QuickEntry | null {
  const today = day(now);
  let text = input.replace(/\s+/g, ' ').trim();
  if (!text) return null;

  const plus = /^\+/.test(text);
  const {date, rest} = takeDate(text, today);
  text = rest;

  // Amount: prefer one with a currency mark, otherwise the last plain number
  const numRe = /(?:(?:₹|rs\.?|inr)\s*)?(\d[\d,]*(?:\.\d+)?)\s*(k|l|lakh|lac)?\b/gi;
  const found = [...text.matchAll(numRe)].filter(m => Number(m[1].replace(/,/g, '')) > 0);
  if (!found.length) return null;
  const marked = found.find(m => /^(?:₹|rs|inr)/i.test(m[0]));
  const pick = marked ?? found[found.length - 1];
  let amount = Number(pick[1].replace(/,/g, ''));
  const unit = (pick[2] ?? '').toLowerCase();
  if (unit === 'k') amount *= 1000;
  else if (unit) amount *= 100000;
  amount = Math.round(amount * 100) / 100;
  if (!isFinite(amount) || amount <= 0) return null;
  text = text.replace(pick[0], ' ');

  // Account: the one whose name shares the most words with what is left
  const words = text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(Boolean);
  let accountId: number | undefined;
  let accountWords = new Set<string>();
  let bestScore = 0;
  let tie = false;
  const mentioned = new Set<string>();
  for (const a of accounts.filter(x => !x.isArchived)) {
    const tokens = a.name.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(t => t.length >= 3 && t !== 'and' && t !== 'bank');
    const hits = tokens.filter(t => words.includes(t));
    hits.forEach(h => mentioned.add(h));
    if (hits.length > bestScore) {
      bestScore = hits.length;
      accountId = a.id;
      accountWords = new Set(hits);
      tie = false;
    } else if (hits.length === bestScore && hits.length > 0) tie = true;
  }
  if (tie) {
    accountId = undefined;
    accountWords = mentioned;
  }

  const type: FlowType = plus || INCOME_WORDS.test(input) ? 'income' : 'expense';
  const descWords = words.filter(w => !accountWords.has(w) && !FILLER.has(w));
  let desc = descWords.join(' ').trim();
  if (!desc) desc = type === 'income' ? 'Income' : 'Expense';
  desc = desc.charAt(0).toUpperCase() + desc.slice(1);

  return {type, amount, desc, date: date ?? toLocalISO(today), ...(accountId != null ? {accountId} : {}), ...(tie ? {ambiguousAccount: true} : {})};
}
