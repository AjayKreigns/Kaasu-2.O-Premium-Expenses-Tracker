const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s.&/(-])([a-z])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
    .replace(/\s+/g, ' ')
    .trim();

/** All-caps bank text reads better in title case; mixed case is left alone. */
const tidy = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t === t.toUpperCase() ? titleCase(t) : t;
};

const looksLikeName = (s: string) => /[A-Za-z]{3}/.test(s) && !/^\d+$/.test(s);

/**
 * Turn a bank narration ("UPI-SWIGGY-SWIGGYUPI@YBL-YESB0YBLUPI-409112345678-PAYMENT FROM PHONE")
 * into a short description a person would write ("Swiggy"). The raw text is kept in the notes.
 */
export function cleanNarration(raw: string, type: 'income' | 'expense'): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (!text) return type === 'income' ? 'Deposit' : 'Withdrawal';
  const parts = text.split('-').map(p => p.trim());
  const head = parts[0].toUpperCase();

  // UPI-<name>-<vpa>-<ifsc>-<rrn>-<note>
  if (head === 'UPI' || head.startsWith('UPI ')) {
    const name = parts[1];
    if (name && looksLikeName(name)) return tidy(name);
    const vpa = parts.find(p => p.includes('@'));
    if (vpa) return tidy(vpa.split('@')[0]);
    return type === 'income' ? 'UPI received' : 'UPI payment';
  }

  // POS <masked card> <merchant>   (also "POS-...")
  const pos = /^(?:POS|ECOM|PURCHASE)[\s-]+[\dXx*]{6,}[\dXx*]*\s+(.+)$/i.exec(text);
  if (pos) return tidy(pos[1]);

  // ATM
  if (/^(ATW|NWD|EAW|ATM)\b/i.test(text)) return 'ATM withdrawal';

  // NEFT / RTGS: "NEFT CR-HDFC0000001-SENDER NAME-..." or "NEFT DR-...-BENEFICIARY-..."
  const transfer = /^(NEFT|RTGS)\s*(CR|DR)?/i.exec(head);
  if (transfer) {
    const who = parts.slice(1).find(p => looksLikeName(p) && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(p) && !/^[A-Z]{4}[A-Z]?\d{6,}/i.test(p));
    const credit = (transfer[2] ?? '').toUpperCase() === 'CR' || type === 'income';
    const kind = transfer[1].toUpperCase();
    return who ? `${kind} ${credit ? 'from' : 'to'} ${tidy(who)}` : `${kind} ${credit ? 'received' : 'transfer'}`;
  }

  // IMPS-<ref>-<name>-<bank>-<acct>-<note>
  if (head.startsWith('IMPS')) {
    const who = parts.slice(1).find(p => looksLikeName(p) && !/^\d/.test(p));
    return who ? `IMPS ${type === 'income' ? 'from' : 'to'} ${tidy(who)}` : type === 'income' ? 'IMPS received' : 'IMPS transfer';
  }

  if (/^ACH\s*[DC]\b/i.test(text)) {
    const body = text.replace(/^ACH\s*[DC]\s*-?\s*/i, '').replace(/[-\s]*\d{4,}.*$/, '');
    return body ? tidy(body) : 'Auto debit';
  }
  if (/^(INT\.?\s*PD|INTEREST)/i.test(text)) return 'Interest credited';
  if (/^(CHQ|CHEQUE)\s*(DEP|DEPOSIT)/i.test(text)) return 'Cheque deposit';
  if (/^(CHQ|CHEQUE)/i.test(text)) return 'Cheque payment';
  if (/^(EMI|LOAN)/i.test(text)) return tidy(text.replace(/\s*\d{6,}.*$/, ''));

  const short = tidy(text.replace(/\s*[-/]?\s*\d{8,}.*$/, ''));
  return (short || text).slice(0, 60);
}
