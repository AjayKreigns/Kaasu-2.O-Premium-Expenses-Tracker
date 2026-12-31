import type {Account, Recurrence, Transaction} from './types';
import {parseLocalDate, toLocalISO} from './dates';

export function exportCSV(expenses: Transaction[], accounts: Account[] = []): void {
  const headers = ['ID', 'Type', 'Amount', 'Description', 'Category', 'Date', 'Recurring', 'Account', 'To account', 'Notes', 'Tags', 'Time'];
  const quote = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  const name = (id?: number) => accounts.find(a => a.id === id)?.name ?? '';
  const rows = expenses.map(e => [
    e.id,
    e.type,
    e.amount,
    quote(e.desc),
    quote(e.category),
    e.date,
    e.recurring || 'none',
    quote(name(e.accountId)),
    quote(name(e.toAccountId)),
    quote(e.notes ?? ''),
    quote((e.tags ?? []).join(' ')),
    e.time ?? '',
  ]);
  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

  const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8;'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = `kaasu_backup_${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Normalise an imported date cell (Date, 'YYYY-MM-DD' or 'DD/MM/YYYY') to 'YYYY-MM-DD'; null if invalid. */
export function normalizeImportDate(cell: unknown): string | null {
  if (cell instanceof Date && !isNaN(cell.getTime())) return toLocalISO(cell);
  const s = String(cell ?? '').trim();
  let y: number, mo: number, d: number;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) {
    y = +m[1];
    mo = +m[2];
    d = +m[3];
  } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) {
    d = +m[1];
    mo = +m[2];
    y = +m[3];
  } else return null;
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return toLocalISO(parseLocalDate(dt));
}

export interface ParsedImport {
  valid: Transaction[];
  skipped: number;
}

/** Parse + validate a CSV/XLSX file. Throws if nothing usable is found; never touches stored data. */
export async function parseImportFile(buffer: ArrayBuffer, accounts: Account[] = []): Promise<ParsedImport> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(new Uint8Array(buffer), {type: 'array', cellDates: true});
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {header: 1, raw: true});
  if (rows.length < 2) throw new Error('Empty or invalid file');

  // Columns: ID, Type, Amount, Description, Category, Date, [Recurring, Account, To account, Notes, Tags, Time]
  const byName = new Map(accounts.map(a => [a.name.trim().toLowerCase(), a.id]));
  const lookup = (cell: unknown) => byName.get(String(cell ?? '').trim().toLowerCase());
  const valid: Transaction[] = [];
  let skipped = 0;
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    const type = String(row[1] ?? '').toLowerCase().trim();
    const amount = Number(row[2]);
    const date = normalizeImportDate(row[5]);
    if ((type !== 'income' && type !== 'expense' && type !== 'transfer') || !isFinite(amount) || amount < 0 || !date) {
      skipped++;
      continue;
    }
    const accountId = lookup(row[7]);
    const toAccountId = lookup(row[8]);
    if (type === 'transfer' && (accountId == null || toAccountId == null || accountId === toAccountId)) {
      skipped++;
      continue;
    }
    const notes = String(row[9] ?? '').trim();
    const tags = String(row[10] ?? '')
      .split(/[\s,#]+/)
      .map(x => x.trim().toLowerCase())
      .filter(Boolean);
    const rec = String(row[6] ?? 'none').toLowerCase().trim();
    const timeCell = /^(\d{1,2}):(\d{2})/.exec(String(row[11] ?? '').trim());
    const time = timeCell && Number(timeCell[1]) < 24 && Number(timeCell[2]) < 60 ? `${timeCell[1].padStart(2, '0')}:${timeCell[2]}` : undefined;
    valid.push({
      type,
      amount,
      desc: String(row[3] ?? '').trim() || 'N/A',
      category: type === 'transfer' ? 'Transfer' : String(row[4] ?? '').trim() || 'Other',
      date,
      ...(time ? {time} : {}),
      ...(accountId != null ? {accountId} : {}),
      ...(type === 'transfer' ? {toAccountId} : {}),
      ...(notes ? {notes} : {}),
      ...(tags.length ? {tags} : {}),
      recurring: (['daily', 'weekly', 'monthly'].includes(rec) ? rec : 'none') as Recurrence,
      lastRecurringDate: date,
    });
  }
  if (valid.length === 0) throw new Error('No valid transactions found');
  return {valid, skipped};
}
