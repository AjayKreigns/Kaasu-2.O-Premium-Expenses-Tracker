import {clusterCells, groupLines, joinItems, lineText, type Line, type TextItem} from './layout';
import {cleanNarration} from './narration';

export type RowStatus = 'ok' | 'fixed' | 'derived' | 'mismatch' | 'unverified';

export interface StatementRow {
  /** YYYY-MM-DD */
  date: string;
  /** Short description for the app */
  desc: string;
  /** The bank's own narration, kept in the notes */
  raw: string;
  ref: string;
  type: 'income' | 'expense';
  amount: number;
  /** Running balance printed after this row */
  balance?: number;
  status: RowStatus;
  note?: string;
  page: number;
  /** Stable fingerprint used to skip rows that were imported before */
  key: string;
}

export interface StatementCheck {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'fail' | 'na';
  detail?: string;
}

export type Verdict = 'verified' | 'partial' | 'review';

export interface Statement {
  bank: string;
  /** Layout was tested against real statements of this bank */
  isTested: boolean;
  accountEnding?: string;
  rows: StatementRow[];
  opening?: number;
  closing?: number;
  from?: string;
  to?: string;
  totalDebits: number;
  totalCredits: number;
  checks: StatementCheck[];
  verdict: Verdict;
  warnings: string[];
}

export class StatementError extends Error {
  constructor(
    public code: 'no-text' | 'no-table' | 'card' | 'password' | 'bad-password' | 'unreadable',
    message: string,
  ) {
    super(message);
    this.name = 'StatementError';
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const close = (a: number, b: number) => Math.abs(a - b) < 0.006;

// ---------- dates and numbers ----------

const MONTHS: Record<string, number> = {jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12};

function ymd(y: number, m: number, d: number): string | null {
  const year = y < 100 ? 2000 + y : y;
  const dt = new Date(year, m - 1, d);
  if (dt.getFullYear() !== year || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** dd/mm/yy, dd-mm-yyyy, dd Mon yyyy, dd-Mon-yy. Indian statements are day first. */
export function parseStatementDate(cell: string): string | null {
  const t = cell.trim();
  if (!t) return null;
  const tryOne = (s: string): string | null => {
    let m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})$/.exec(s);
    if (m) return ymd(+m[3], +m[2], +m[1]);
    m = /^(\d{1,2})[\s\-/]([A-Za-z]{3})[A-Za-z]*[\s\-/,]*(\d{4}|\d{2})$/.exec(s);
    if (m && MONTHS[m[2].toLowerCase()]) return ymd(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
    return null;
  };
  const words = t.split(/\s+/);
  return tryOne(t) ?? tryOne(words[0]) ?? tryOne(words.slice(0, 3).join(' '));
}

const AMOUNT_RE = /^\(?-?\s?(?:₹|rs\.?)?\s?[\d,]*\d\.\d{1,2}\)?(?:\s?(?:cr|dr)\.?)?$/i;
const isAmountLike = (s: string) => AMOUNT_RE.test(s.trim());
const isCrDr = (s: string) => /^(cr|dr)\.?$/i.test(s.trim());

function toNumber(s: string): number | undefined {
  const t = s.trim();
  if (!t) return undefined;
  const neg = /^\(.*\)$/.test(t) || /^-/.test(t) || /\bdr\.?$/i.test(t);
  const n = Number(t.replace(/[^\d.]/g, ''));
  if (!isFinite(n) || !/\d/.test(t)) return undefined;
  return neg ? -n : n;
}

// ---------- columns ----------

type ColKey = 'date' | 'valueDate' | 'narration' | 'ref' | 'debit' | 'credit' | 'balance' | 'other';
interface Column {
  key: ColKey;
  label: string;
  x0: number;
  x1: number;
}

const ALIASES: [ColKey, RegExp][] = [
  ['valueDate', /^value\s*(dt|date)\.?$/i],
  ['date', /^(txn\.?\s*|tran(saction)?\.?\s*|posting\s*)?date\.?$|^dt\.?$/i],
  ['narration', /narration|description|particulars|details|remarks/i],
  ['ref', /chq|cheque|ref/i],
  ['debit', /withdrawal|debit|^dr\.?$|paid\s*out/i],
  ['credit', /deposit|credit|^cr\.?$|paid\s*in/i],
  ['balance', /balance/i],
];

const classify = (label: string): ColKey => ALIASES.find(([, re]) => re.test(label.trim()))?.[0] ?? 'other';
const isAmountKey = (k: ColKey) => k === 'debit' || k === 'credit' || k === 'balance';

interface Header {
  index: number;
  span: number;
  columns: Column[];
  words: Set<string>;
}

function findHeader(lines: Line[]): Header | null {
  for (let i = 0; i < lines.length; i++) {
    for (const span of [1, 2]) {
      const group = lines.slice(i, i + span);
      if (group.length < span || group.some(l => l.page !== lines[i].page)) continue;
      if (span === 2 && lines[i].y - lines[i + 1].y > 2.6 * Math.max(lines[i].h, 1)) continue;
      const cells = clusterCells(group.flatMap(l => l.items));
      const columns: Column[] = [];
      for (const c of cells) {
        const key = classify(c.text);
        if (key !== 'other' && columns.some(x => x.key === key)) continue;
        columns.push({key, label: c.text, x0: c.x0, x1: c.x1});
      }
      const keys = new Set(columns.map(c => c.key));
      if (keys.has('date') && keys.has('balance') && (keys.has('debit') || keys.has('credit')) && (keys.has('narration') || keys.has('ref'))) {
        const words = new Set(columns.flatMap(c => c.label.toLowerCase().split(/[\s./]+/)).filter(Boolean));
        return {index: i, span, columns: columns.sort((a, b) => a.x0 - b.x0), words};
      }
    }
  }
  return null;
}

const isHeaderLike = (line: Line, words: Set<string>) => {
  const ws = lineText(line)
    .toLowerCase()
    .split(/[\s./]+/)
    .filter(Boolean);
  return ws.length > 0 && ws.every(w => words.has(w));
};

interface Placed {
  date: string;
  valueDate: string;
  narration: string;
  /** True when the narration text reaches the right edge, i.e. the bank cut it mid-word */
  narrationEnd: number;
  narrationSpaced: boolean;
  ref: string;
  debit?: number;
  credit?: number;
  balance?: number;
  hasAmounts: boolean;
}

function place(line: Line, columns: Column[]): Placed {
  const buckets = new Map<Column, TextItem[]>();
  const add = (c: Column, it: TextItem) => buckets.set(c, [...(buckets.get(c) ?? []), it]);
  const amountCols = columns.filter(c => isAmountKey(c.key));

  for (const it of line.items) {
    let target: Column | undefined;
    if (isAmountLike(it.str) || isCrDr(it.str)) {
      let best: Column | undefined;
      let bestD = Infinity;
      for (const c of amountCols) {
        const d = Math.min(Math.abs(it.x1 - c.x1), Math.abs(it.x0 - c.x0), Math.abs((it.x0 + it.x1) / 2 - (c.x0 + c.x1) / 2));
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (best && bestD <= Math.max(30, 0.9 * (best.x1 - best.x0))) target = best;
    }
    if (!target) {
      const tol = 0.8 * Math.max(it.h, 1) + 2;
      for (const c of columns) if (c.x0 - tol <= it.x0) target = c;
      if (target && isAmountKey(target.key)) target = undefined;
    }
    if (target) add(target, it);
  }

  const text = (key: ColKey) => {
    const items = columns.filter(c => c.key === key).flatMap(c => buckets.get(c) ?? []);
    return joinItems(items);
  };
  const num = (key: ColKey) => {
    const s = text(key);
    return s ? toNumber(s) : undefined;
  };
  const narrationItems = columns.filter(c => c.key === 'narration').flatMap(c => buckets.get(c) ?? []);
  const debit = num('debit');
  const credit = num('credit');
  const balance = num('balance');
  return {
    date: text('date'),
    valueDate: text('valueDate'),
    narration: joinItems(narrationItems),
    narrationEnd: narrationItems.length ? Math.max(...narrationItems.map(i => i.x1)) : 0,
    narrationSpaced: narrationItems.some(i => /^\s|\s$/.test(i.str)),
    ref: text('ref'),
    debit,
    credit,
    balance,
    hasAmounts: debit !== undefined || credit !== undefined || balance !== undefined,
  };
}

interface Raw {
  page: number;
  y: number;
  date: string;
  fragments: {text: string; end: number; spaced: boolean}[];
  ref: string;
  debit?: number;
  credit?: number;
  balance?: number;
}

const STOP_LINE = /^(hdfc bank limited|closing balance includes|this is a computer|registered office|contents of this statement|state account branch|generated (on|by)|page\s*(no|\d)|\*+)/i;
const SUMMARY_LINE = /statement\s*summary|opening\s*balance.*(dr|cr)\s*count|^opening\s*balance\b.*\bclosing\s*bal/i;

// ---------- main ----------

export function parseStatement(items: TextItem[]): Statement {
  const lines = groupLines(items);
  const fullText = lines.map(lineText).join('\n');
  if (!fullText.trim()) throw new StatementError('no-text', 'This PDF has no readable text. It is probably a scan or a photo.');
  if (/credit\s*card\s*statement|total\s*amount\s*due|minimum\s*amount\s*due|statement\s*for\s*hdfc\s*bank\s*credit\s*card/i.test(fullText)) {
    throw new StatementError('card', 'This looks like a credit card statement. Only savings and current account statements are supported for now.');
  }
  const header = findHeader(lines);
  if (!header) throw new StatementError('no-table', 'No transaction table was found (looking for Date, Narration, Withdrawal, Deposit and Balance columns).');

  const bank = /hdfc\s*bank/i.test(fullText) ? 'HDFC Bank' : /icici/i.test(fullText) ? 'ICICI Bank' : /state\s*bank\s*of\s*india/i.test(fullText) ? 'SBI' : /axis\s*bank/i.test(fullText) ? 'Axis Bank' : /kotak/i.test(fullText) ? 'Kotak Bank' : 'Bank';
  const isTested = bank === 'HDFC Bank';
  const accountEnding = /account\s*(?:no|number)\.?\s*:?\s*[0-9xX*]*?(\d{4})\b/i.exec(fullText)?.[1];
  const warnings: string[] = [];
  if (!isTested) warnings.push(`${bank} statements haven't been tested yet. Check every row before importing.`);

  const pagesWithHeader = new Set(lines.filter(l => isHeaderLike(l, header.words) && l.items.length >= 2).map(l => l.page));

  // ----- rows -----
  const raws: Raw[] = [];
  let cur: Raw | null = null;
  let started = false;
  let prevPage = -1;
  let prevY = 0;
  const summaryLines: Line[] = [];
  let ended = false;
  const typicalH = (() => {
    const hs = lines.map(l => l.h).sort((a, b) => a - b);
    return hs[Math.floor(hs.length / 2)] || 8;
  })();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const text = lineText(line);
    if (ended) {
      if (summaryLines.length < 8) summaryLines.push(line);
      continue;
    }
    if (line.page !== prevPage) {
      prevPage = line.page;
      cur = null;
      if (pagesWithHeader.has(line.page) && i > header.index + header.span - 1) started = false;
    }
    if (i >= header.index && i < header.index + header.span) {
      started = true;
      cur = null;
      continue;
    }
    if (isHeaderLike(line, header.words) && line.items.length >= 2) {
      started = true;
      cur = null;
      continue;
    }
    if (!started) continue;
    if (SUMMARY_LINE.test(text)) {
      ended = true;
      cur = null;
      summaryLines.push(line);
      continue;
    }

    const p = place(line, header.columns);
    const date = parseStatementDate(p.date);
    if (date) {
      cur = {page: line.page, y: line.y, date, fragments: p.narration ? [{text: p.narration, end: p.narrationEnd, spaced: p.narrationSpaced}] : [], ref: p.ref, debit: p.debit, credit: p.credit, balance: p.balance};
      raws.push(cur);
      prevY = line.y;
      continue;
    }
    if (!cur) continue;
    if (STOP_LINE.test(text) || prevY - line.y > 2.4 * Math.max(line.h, typicalH)) {
      cur = null;
      continue;
    }
    if (p.hasAmounts) {
      // Amounts printed on a wrapped line complete the row; anything else ends it
      if (cur.balance === undefined && cur.debit === undefined && cur.credit === undefined) {
        cur.debit = p.debit;
        cur.credit = p.credit;
        cur.balance = p.balance;
      } else {
        cur = null;
        continue;
      }
    }
    if (p.narration) cur.fragments.push({text: p.narration, end: p.narrationEnd, spaced: p.narrationSpaced});
    if (p.ref) cur.ref = cur.ref ? `${cur.ref}${p.ref}` : p.ref;
    prevY = line.y;
  }

  if (raws.length === 0) throw new StatementError('no-table', 'The table was found but no dated transactions were read from it.');

  // ----- summary block -----
  let summary: {opening: number; drCount: number; crCount: number; debits: number; credits: number; closing: number} | undefined;
  for (const l of summaryLines) {
    const nums = lineText(l)
      .split(/\s+/)
      .filter(t => /^\(?-?[\d,]*\d(\.\d+)?\)?$/.test(t));
    if (nums.length === 6) {
      const v = nums.map(n => toNumber(n) as number);
      if (v.every(n => n !== undefined && isFinite(n))) {
        summary = {opening: v[0], drCount: v[1], crCount: v[2], debits: v[3], credits: v[4], closing: v[5]};
        break;
      }
    }
  }

  // ----- order: oldest first. Chain the running balance both ways and keep the better fit -----
  const link = (list: Raw[]) => {
    let hits = 0;
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1].balance;
      const b = list[i].balance;
      const s = (list[i].credit ?? 0) - (list[i].debit ?? 0);
      if (a !== undefined && b !== undefined && close(b - a, s)) hits++;
    }
    return hits;
  };
  const ordered = link([...raws].reverse()) > link(raws) ? [...raws].reverse() : raws;

  // ----- build + reconcile -----
  // Banks cut long narrations at a fixed number of characters, even mid-word. A fragment as long as
  // the longest one that has a continuation was cut by the bank, so the next one joins without a space.
  const continued = ordered.flatMap(r => r.fragments.slice(0, -1).map(f => f.text.length));
  const wrapLen = Math.max(0, ...continued);
  // A bank that cuts mid-word makes nearly every continued line the same length; word-wrapping banks vary.
  const hardCut = wrapLen >= 20 && continued.filter(n => n >= wrapLen - 1).length >= 0.7 * continued.length;
  const rows: StatementRow[] = [];
  let prev: number | undefined = summary?.opening;
  const opening = summary?.opening;
  let skipped = 0;

  for (const r of ordered) {
    const rawText = r.fragments
      .map((f, idx) => {
        if (idx === 0) return f.text;
        const before = r.fragments[idx - 1];
        const hardWrap = !before.spaced && !f.spaced && (before.text.endsWith('-') || (hardCut && before.text.length >= wrapLen));
        return (hardWrap ? '' : ' ') + f.text;
      })
      .join('')
      .replace(/\s+/g, ' ')
      .trim();

    let signed: number | undefined;
    let note: string | undefined;
    if (r.debit !== undefined && r.credit !== undefined && r.debit !== 0 && r.credit !== 0) {
      note = 'Both a withdrawal and a deposit were read for this row.';
      signed = r2(r.credit - r.debit);
    } else if (r.debit !== undefined && r.debit !== 0) signed = -Math.abs(r.debit);
    else if (r.credit !== undefined && r.credit !== 0) signed = Math.abs(r.credit);

    let status: RowStatus = 'unverified';
    if (r.balance !== undefined && prev !== undefined) {
      const delta = r2(r.balance - prev);
      if (signed !== undefined) {
        if (!note && close(delta, signed)) status = 'ok';
        else if (!note && close(delta, -signed)) {
          status = 'fixed';
          signed = delta;
          note = 'Debit and credit were swapped in the PDF columns; corrected from the running balance.';
        } else {
          status = 'mismatch';
          note = note ?? `The balance moved by ${delta.toFixed(2)} but this row says ${signed.toFixed(2)}. A transaction may be missing just above it.`;
        }
      } else if (delta !== 0) {
        status = 'derived';
        signed = delta;
        note = 'The amount was not read from its column; taken from the change in balance.';
      } else {
        skipped++;
        prev = r.balance;
        continue;
      }
    } else if (signed === undefined) {
      skipped++;
      if (r.balance !== undefined) prev = r.balance;
      continue;
    }

    const amount = r2(Math.abs(signed ?? 0));
    if (amount === 0) {
      skipped++;
      if (r.balance !== undefined) prev = r.balance;
      continue;
    }
    const type = (signed ?? 0) > 0 ? 'income' : 'expense';
    rows.push({
      date: r.date,
      desc: cleanNarration(rawText, type),
      raw: rawText,
      ref: r.ref,
      type,
      amount,
      balance: r.balance,
      status,
      note,
      page: r.page,
      key: [bank.toLowerCase().replace(/\W+/g, ''), r.date, type, amount.toFixed(2), r.balance !== undefined ? r.balance.toFixed(2) : '', r.ref].join('|'),
    });
    prev = r.balance !== undefined ? r.balance : prev !== undefined ? r2(prev + (signed ?? 0)) : undefined;
  }
  if (skipped) warnings.push(`${skipped} line${skipped === 1 ? '' : 's'} with a date but no amount were ignored.`);
  if (rows.length === 0) throw new StatementError('no-table', 'No transactions with amounts were read from this statement.');

  // ----- checks -----
  const totalDebits = r2(rows.filter(r => r.type === 'expense').reduce((s, r) => s + r.amount, 0));
  const totalCredits = r2(rows.filter(r => r.type === 'income').reduce((s, r) => s + r.amount, 0));
  const count = (s: RowStatus) => rows.filter(r => r.status === s).length;
  const lastBalance = [...rows].reverse().find(r => r.balance !== undefined)?.balance;
  const closing = summary?.closing ?? lastBalance;
  const checks: StatementCheck[] = [];

  const bad = count('mismatch');
  const soft = count('fixed') + count('derived');
  const unver = count('unverified');
  checks.push({
    id: 'balance',
    label: 'Every transaction matches the running balance',
    status: bad ? 'fail' : soft || unver ? 'warn' : 'pass',
    detail: bad ? `${bad} row${bad === 1 ? ' does' : 's do'} not add up` : soft ? `${soft} row${soft === 1 ? ' was' : 's were'} corrected from the balance` : unver ? `${unver} row${unver === 1 ? ' has' : 's have'} nothing to check against` : `${rows.length} of ${rows.length} rows add up`,
  });

  if (opening !== undefined && closing !== undefined) {
    const expect = r2(opening + totalCredits - totalDebits);
    checks.push({
      id: 'closing',
      label: 'Opening balance + deposits − withdrawals = closing balance',
      status: close(expect, closing) ? 'pass' : 'fail',
      detail: close(expect, closing) ? undefined : `Expected ${expect.toFixed(2)}, statement says ${closing.toFixed(2)}`,
    });
  } else checks.push({id: 'closing', label: 'Opening balance + deposits − withdrawals = closing balance', status: 'na', detail: 'This statement has no summary block to compare with'});

  if (summary) {
    const dr = rows.filter(r => r.type === 'expense').length;
    const cr = rows.length - dr;
    const okTotals = close(summary.debits, totalDebits) && close(summary.credits, totalCredits);
    const okCounts = summary.drCount === dr && summary.crCount === cr;
    checks.push({
      id: 'totals',
      label: 'Totals and counts match the statement summary',
      status: okTotals && okCounts ? 'pass' : 'fail',
      detail: okTotals && okCounts ? undefined : `Read ${dr} withdrawals (${totalDebits.toFixed(2)}) and ${cr} deposits (${totalCredits.toFixed(2)}); the statement says ${summary.drCount} (${summary.debits.toFixed(2)}) and ${summary.crCount} (${summary.credits.toFixed(2)})`,
    });
  } else checks.push({id: 'totals', label: 'Totals and counts match the statement summary', status: 'na', detail: 'No summary block found'});

  const verdict: Verdict = checks.some(c => c.status === 'fail') ? 'review' : checks.some(c => c.status === 'warn') ? 'partial' : 'verified';

  const dates = rows.map(r => r.date).sort();
  return {
    bank,
    isTested,
    accountEnding,
    rows,
    opening,
    closing,
    from: dates[0],
    to: dates[dates.length - 1],
    totalDebits,
    totalCredits,
    checks,
    verdict,
    warnings,
  };
}
