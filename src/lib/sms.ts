import type {FlowType} from './types';
import {toLocalISO} from './dates';

export interface ParsedMessage {
  type: FlowType;
  amount: number;
  desc: string;
  date?: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function parseDate(text: string): string | undefined {
  let m = /\b(\d{1,2})[-/ ]([A-Za-z]{3})[a-z]*[-/ ,]*(\d{2,4})\b/.exec(text);
  if (m) {
    const mo = MONTHS.indexOf(m[2].toLowerCase());
    if (mo >= 0) return toLocalISO(new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], mo, +m[1]));
  }
  m = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/.exec(text);
  if (m) {
    const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const d = new Date(y, +m[2] - 1, +m[1]);
    if (d.getMonth() === +m[2] - 1) return toLocalISO(d);
  }
  return undefined;
}

/**
 * Read a bank / UPI SMS or notification and pull out the amount, direction and merchant.
 * Works on the common Indian formats ("Rs.1,200.00 debited…", "INR 500 credited…", "paid Rs 99 to Swiggy").
 * Returns null when no amount is found; the caller always lets the user review before saving.
 */
export function parseBankMessage(raw: string): ParsedMessage | null {
  const text = raw.replace(/\s+/g, ' ').trim();
  const amt = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(text) ?? /([\d,]+(?:\.\d{1,2})?)\s*(?:rs\.?|inr)\b/i.exec(text);
  if (!amt) return null;
  const amount = Number(amt[1].replace(/,/g, ''));
  if (!isFinite(amount) || amount <= 0) return null;

  const lower = text.toLowerCase();
  const credit = /\b(credited|received|deposited|refund(?:ed)?|cashback)\b/.test(lower);
  const debit = /\b(debited|spent|paid|sent|withdrawn|purchase|purchased|transferred|payment of)\b/.test(lower);
  const type: FlowType = credit && !debit ? 'income' : 'expense';

  let desc = '';
  const pick = (re: RegExp) => re.exec(text)?.[1]?.trim();
  desc =
    pick(/\b(?:at|to|towards)\s+([A-Za-z0-9&@.' -]{2,32}?)(?=\s+(?:on|via|ref|upi|using|from|for|avl|bal|\.|,|$))/i) ??
    pick(/\bfrom\s+([A-Za-z0-9&@.' -]{2,32}?)(?=\s+(?:on|via|ref|upi|using|to|avl|bal|\.|,|$))/i) ??
    pick(/\binfo[:\- ]+([A-Za-z0-9&@.' /-]{2,32})/i) ??
    '';
  desc = desc.replace(/\s+(?:a\/c|ac|account).*$/i, '').replace(/[.\s]+$/, '');
  if (!desc) desc = type === 'income' ? 'Money received' : 'Bank debit';

  return {type, amount, desc, date: parseDate(text)};
}
