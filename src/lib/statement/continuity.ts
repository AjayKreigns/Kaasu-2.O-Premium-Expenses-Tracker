import type {Account, Transaction} from '../types';
import type {StatementRow} from './parse';
import type {Dup} from './dedupe';

export interface ImportNote {
  title: string;
  detail: string;
}

interface Imported {
  date: string;
  type: string;
  amount: number;
  balance?: number;
  accountId?: number;
}

/** Read back what an earlier import stored: `bank|date|type|amount|balance|ref` */
function readKey(t: Transaction): Imported | null {
  if (!t.importKey) return null;
  const [, date, type, amount, balance] = t.importKey.split('|');
  if (!date || !type) return null;
  const bal = balance === undefined || balance === '' ? undefined : Number(balance);
  return {date, type, amount: Number(amount), balance: Number.isFinite(bal) ? bal : undefined, accountId: t.accountId};
}

const near = (a: number | undefined, b: number | undefined) => a !== undefined && b !== undefined && Math.abs(a - b) < 0.01;
const money = (n: number) => n.toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2});

export interface ReviewInput {
  rows: Pick<StatementRow, 'key' | 'date'>[];
  dups: (Dup | undefined)[];
  opening?: number;
  closing?: number;
  accountEnding?: string;
  existing: Transaction[];
  accounts: Account[];
  account: Account | undefined;
  formatDate: (iso: string) => string;
}

/**
 * Sanity checks run before an import, on top of the per-row duplicate check. Each note is a warning, never a block:
 *  - the rows were already imported into a different account (wrong account chosen)
 *  - the statement's account ending differs from the one this account was imported from before
 *  - the statement does not continue from the last imported one (a stretch of days may be missing)
 *  - rows fall inside dates already imported but match nothing (a different layout, or another account's statement)
 */
export function reviewImport(i: ReviewInput): ImportNote[] {
  const notes: ImportNote[] = [];
  const {account, rows} = i;
  if (!account || rows.length === 0) return notes;
  const name = (id?: number) => i.accounts.find(a => a.id === id)?.name ?? 'another account';

  // 1. Already imported, but into another account
  const keys = new Map<string, number | undefined>();
  for (const t of i.existing) if (t.importKey && t.accountId !== account.id) keys.set(t.importKey, t.accountId);
  const elsewhere = rows.filter(r => keys.has(r.key));
  if (elsewhere.length > 0) {
    const owner = keys.get(elsewhere[0].key);
    notes.push({
      title: `${elsewhere.length} of ${rows.length} rows are already in ${name(owner)}`,
      detail: `These transactions were imported earlier into ${name(owner)}, not ${account.name}. If this statement belongs to ${name(owner)}, choose that account instead, or they will be counted twice.`,
    });
  }

  // 2. Account ending differs from what this account was imported from before
  if (i.accountEnding) {
    if (account.statementEnding && account.statementEnding !== i.accountEnding) {
      notes.push({
        title: `This statement is for account ending ${i.accountEnding}`,
        detail: `${account.name} was last imported from a statement for account ending ${account.statementEnding}. Check you picked the right account.`,
      });
    } else if (!account.statementEnding) {
      const other = i.accounts.find(a => a.id !== account.id && a.statementEnding === i.accountEnding);
      if (other) notes.push({title: `Account ending ${i.accountEnding} was imported into ${other.name}`, detail: `Statements for this bank account went into ${other.name} before. Check you picked the right account.`});
    }
  }

  // 3 and 4 need an earlier import into this account
  const before = i.existing.filter(t => t.accountId === account.id).map(readKey).filter((t): t is Imported => !!t);
  if (before.length === 0) return notes;
  const dates = before.map(t => t.date).sort();
  const earliest = dates[0];
  const latest = dates[dates.length - 1];
  const rowDates = rows.map(r => r.date).sort();
  const first = rowDates[0];
  const last = rowDates[rowDates.length - 1];

  const exact = i.dups.filter(d => d === 'exact').length;
  // Starting on the very last imported day with nothing matching still counts as a continuation
  if (first > latest || (first === latest && exact === 0)) {
    // Later than everything imported: it should open at the balance the last import closed on
    const balances = before.filter(t => t.date === latest && t.balance !== undefined).map(t => t.balance as number);
    if (i.opening !== undefined && balances.length > 0 && !balances.some(b => near(b, i.opening))) {
      notes.push({
        title: 'This statement does not continue from the last one you imported',
        detail: `Your last imported transaction is on ${i.formatDate(latest)} with a balance of ₹${money(balances[balances.length - 1])}, but this statement opens at ₹${money(i.opening)} and starts on ${i.formatDate(first)}. Transactions in between may be missing; import the statement for that period too.`,
      });
    }
  } else if (last < earliest || (last === earliest && exact === 0)) {
    // Earlier than everything imported: it should close at the balance just before the first import
    const prior = before.filter(t => t.date === earliest && t.balance !== undefined).map(t => (t.balance as number) - (t.type === 'income' ? t.amount : -t.amount));
    if (i.closing !== undefined && prior.length > 0 && !prior.some(b => near(b, i.closing))) {
      notes.push({
        title: 'This statement does not lead into the one you imported earlier',
        detail: `It closes at ₹${money(i.closing)} on ${i.formatDate(last)}, but your earliest imported transaction (${i.formatDate(earliest)}) follows a balance of ₹${money(prior[0])}. Transactions in between may be missing.`,
      });
    }
  } else {
    // Overlaps what is already there: rows strictly inside the imported dates should be matches
    const stray = rows.filter((r, n) => !i.dups[n] && r.date > earliest && r.date < latest).length;
    if (exact > 0 && stray > 0) {
      notes.push({
        title: `${stray} row${stray === 1 ? '' : 's'} fall inside dates you already imported but match nothing`,
        detail: 'Other rows from these dates matched, so these may be transactions that were missed last time, or the same ones read differently. Check them before importing.',
      });
    }
  }
  return notes;
}
