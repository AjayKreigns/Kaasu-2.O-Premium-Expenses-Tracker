import {CURRENCIES} from './settings';

let activeCode = 'INR';
const formatters = new Map<string, Intl.NumberFormat>();

/** Called by the store whenever the base currency changes. */
export function setActiveCurrency(code: string) {
  activeCode = code;
}
export const getActiveCurrency = () => activeCode;

function formatterFor(code: string): Intl.NumberFormat {
  let f = formatters.get(code);
  if (!f) {
    const locale = CURRENCIES.find(c => c.code === code)?.locale ?? 'en-US';
    f = new Intl.NumberFormat(locale, {style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 2});
    formatters.set(code, f);
  }
  return f;
}

export function currencySymbol(code: string = activeCode): string {
  return formatterFor(code).formatToParts(0).find(p => p.type === 'currency')?.value ?? code;
}

/** Amount in any currency; the sign is dropped (use formatSigned for it). */
export function formatMoneyIn(amount: number, code: string = activeCode): string {
  return formatterFor(code).format(Math.abs(amount));
}

export function formatMoney(amount: number): string {
  return formatMoneyIn(amount, activeCode);
}

/** Signed version: -₹1,200 */
export function formatSigned(amount: number): string {
  return (amount < 0 ? '-' : '') + formatMoney(amount);
}

/** Compact axis label: ₹1.2k, ₹3.4L (lakh/crore for rupees) */
export function formatCompact(amount: number): string {
  const n = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  const sym = currencySymbol();
  if (activeCode === 'INR') {
    if (n >= 10000000) return `${sign}${sym}${+(n / 10000000).toFixed(1)}Cr`;
    if (n >= 100000) return `${sign}${sym}${+(n / 100000).toFixed(1)}L`;
  } else if (n >= 1000000) return `${sign}${sym}${+(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${sign}${sym}${+(n / 1000).toFixed(1)}k`;
  return `${sign}${sym}${Math.round(n)}`;
}

/** Money for the PDF: jsPDF's built-in fonts have no rupee/euro glyphs and choke on narrow spaces. */
export function formatPDFMoney(amount: number): string {
  const locale = CURRENCIES.find(c => c.code === activeCode)?.locale ?? 'en-US';
  const str = Number(Math.abs(amount))
    .toLocaleString(locale, {minimumFractionDigits: 0, maximumFractionDigits: 2})
    .replace(/[\u202F\u00A0\s]/g, '');
  return (activeCode === 'INR' ? 'Rs. ' : `${activeCode} `) + str;
}
