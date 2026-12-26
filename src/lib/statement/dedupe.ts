import type {Transaction} from '../types';
import type {StatementRow} from './parse';

export type Dup = 'exact' | 'similar' | 'nearby' | 'transfer';

/** How many days a bank's posting date may differ from the date you entered (late-night spends, weekends, UPI settlement). */
export const DATE_TOLERANCE_DAYS = 1;

const day = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, (m || 1) - 1, d || 1) / 86400000);
};

/**
 * Mark statement rows that are already in the app, so overlapping statements are never counted twice.
 *  - exact:    an earlier statement import has the same fingerprint (bank, date, type, amount, balance, reference)
 *  - similar:  an entry you typed in has the same type and amount on the same date
 *  - nearby:   the same, but dated one day either side (shown separately, so a genuine second purchase can be ticked back)
 *  - transfer: a transfer you entered between your own accounts is this statement's withdrawal (money left this
 *              account) or deposit (money arrived in it), same amount, same date window
 * Entries are matched on the exact date first, then the neighbouring day, and each entry claims only one row.
 * Only the chosen account is searched.
 */
export function markDuplicates(rows: Pick<StatementRow, 'key' | 'date' | 'type' | 'amount'>[], existing: Transaction[], accountId: number | undefined): (Dup | undefined)[] {
  const imported = new Set(existing.filter(t => t.accountId === accountId && t.importKey).map(t => t.importKey));
  const manual = existing.filter(t => !t.importKey && t.type !== 'transfer' && t.accountId === accountId);
  const transfers = existing.filter(t => t.type === 'transfer' && accountId !== undefined && (t.accountId === accountId || t.toAccountId === accountId));
  const used = new Set<Transaction>();
  const out: (Dup | undefined)[] = rows.map(r => (imported.has(r.key) ? 'exact' : undefined));

  const sameAmount = (t: Transaction, r: {amount: number}) => Math.abs(t.amount - r.amount) < 0.005;
  // A withdrawal is the source side of a transfer; a deposit is the destination side.
  const transferFits = (t: Transaction, r: {type: string}) => (r.type === 'expense' ? t.accountId === accountId : t.toAccountId === accountId);

  for (let gap = 0; gap <= DATE_TOLERANCE_DAYS; gap++) {
    rows.forEach((r, i) => {
      if (out[i]) return;
      const near = (t: Transaction) => !used.has(t) && Math.abs(day(t.date) - day(r.date)) === gap && sameAmount(t, r);
      const typed = manual.find(t => t.type === r.type && near(t));
      if (typed) {
        used.add(typed);
        out[i] = gap === 0 ? 'similar' : 'nearby';
        return;
      }
      const moved = transfers.find(t => transferFits(t, r) && near(t));
      if (moved) {
        used.add(moved);
        out[i] = 'transfer';
      }
    });
  }
  return out;
}
