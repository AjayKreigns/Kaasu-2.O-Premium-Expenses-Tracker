// Run: node scripts/statement-test.mjs
// Bundles the statement engine, builds synthetic statement PDFs and checks the parser against them.
import {build} from 'esbuild';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {buildBlankPdf, buildPlainPdf, buildStatementPdf} from './statement-fixture.mjs';

const out = join(mkdtempSync(join(tmpdir(), 'stmt-')), 'engine.mjs');
await build({entryPoints: [resolve('src/lib/statement/index.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error'});
const {readStatement, StatementError, markDuplicates: markDuplicatesFn, reviewImport} = await import(pathToFileURL(out).href);

let failed = 0;
let passed = 0;
const ok = (cond, name, extra = '') => {
  if (cond) passed++;
  else {
    failed++;
    console.log(`  FAIL ${name} ${extra}`);
  }
};
const section = n => console.log(`\n${n}`);
const read = (bytes, pw) => readStatement(pdfjs, bytes, pw);
const sameRows = (st, fx) =>
  st.rows.length === fx.rows.length &&
  st.rows.every((r, i) => r.date === fx.rows[i].iso && r.type === fx.rows[i].type && Math.abs(r.amount - fx.rows[i].amount) < 0.005 && Math.abs((r.balance ?? NaN) - fx.rows[i].balance) < 0.005);

section('1. clean statement, 2 pages, wrapped narrations');
{
  const fx = buildStatementPdf();
  const st = await read(fx.bytes);
  console.log(`  ${st.rows.length} rows, ${fx.pages} pages, verdict ${st.verdict}`);
  ok(fx.pages >= 2, 'fixture spans pages');
  ok(st.bank === 'HDFC Bank', 'bank detected', st.bank);
  ok(st.accountEnding === '6789', 'account ending', String(st.accountEnding));
  ok(sameRows(st, fx), 'every row matches date/type/amount/balance');
  ok(st.rows.every(r => r.status === 'ok'), 'all rows reconcile', JSON.stringify(st.rows.filter(r => r.status !== 'ok').slice(0, 2)));
  ok(st.verdict === 'verified', 'verdict verified', st.verdict + JSON.stringify(st.checks));
  ok(Math.abs(st.opening - fx.opening) < 0.005 && Math.abs(st.closing - fx.closing) < 0.005, 'opening and closing');
  const bad = st.rows.filter((r, i) => r.desc !== fx.rows[i].desc);
  ok(bad.length === 0, 'descriptions cleaned', bad.slice(0, 3).map(r => `${r.desc} ≠ ${r.raw}`).join(' | '));
  const rawBad = st.rows.filter((r, i) => r.raw !== fx.rows[i].narration);
  ok(rawBad.length === 0, 'wrapped narrations rejoined exactly', rawBad.slice(0, 2).map(r => r.raw).join(' | '));
  ok(new Set(st.rows.map(r => r.key)).size === st.rows.length, 'keys are unique');
}

section('2. amount alignment: left, centre, right');
for (const align of ['left', 'center', 'right']) {
  const fx = buildStatementPdf({align});
  const st = await read(fx.bytes);
  ok(sameRows(st, fx) && st.verdict === 'verified', `align ${align}`, `${st.rows.length}/${fx.rows.length} ${st.verdict}`);
}

section('2b. word-wrapped narrations and a two-line header');
for (const [name, opts] of [
  ['word wrap', {wrapMode: 'word'}],
  ['two-line header', {twoLineHeader: true}],
  ['both, left aligned', {wrapMode: 'word', twoLineHeader: true, align: 'left'}],
]) {
  const fx = buildStatementPdf(opts);
  const st = await read(fx.bytes);
  const rawBad = st.rows.filter((r, i) => r.raw !== fx.rows[i].narration);
  ok(sameRows(st, fx) && st.verdict === 'verified', name, `${st.rows.length}/${fx.rows.length} ${st.verdict}`);
  ok(rawBad.length === 0, `${name}: narrations rejoined`, rawBad.slice(0, 2).map(r => r.raw).join(' | '));
}

section('3. newest first');
{
  const fx = buildStatementPdf({newestFirst: true});
  const st = await read(fx.bytes);
  ok(sameRows(st, fx) && st.verdict === 'verified', 'reordered oldest first and verified', `${st.rows.length}/${fx.rows.length} ${st.verdict}`);
}

section('4. an amount in the wrong column is corrected from the balance');
{
  const fx = buildStatementPdf({swapRow: 10});
  const st = await read(fx.bytes);
  const fixed = st.rows.filter(r => r.status === 'fixed');
  ok(sameRows(st, fx), 'rows still correct after the fix');
  ok(fixed.length === 1 && fixed[0].note, 'exactly one fixed row, with a note', JSON.stringify(st.rows.map(r => r.status)));
  ok(st.verdict === 'partial', 'verdict partial', st.verdict);
}

section('5. a missing transaction is detected');
{
  const fx = buildStatementPdf({dropRow: 20});
  const st = await read(fx.bytes);
  const mism = st.rows.filter(r => r.status === 'mismatch');
  ok(mism.length === 1, 'exactly one mismatching row (the one after the gap)', String(mism.length));
  ok(mism[0] && /missing/i.test(mism[0].note), 'note mentions a missing transaction');
  ok(st.verdict === 'review', 'verdict review', st.verdict);
  ok(st.checks.find(c => c.id === 'totals').status === 'fail', 'summary totals fail');
}

section('6. no summary block');
{
  const fx = buildStatementPdf({noSummary: true});
  const st = await read(fx.bytes);
  ok(sameRows(st, fx), 'rows correct');
  ok(st.rows[0].status === 'unverified' && st.rows.slice(1).every(r => r.status === 'ok'), 'only the first row is unchecked');
  ok(st.verdict === 'partial', 'verdict partial', st.verdict);
}

section('7. password protected');
{
  const fx = buildStatementPdf({password: '123456'});
  let code = '';
  try {
    await read(fx.bytes);
  } catch (e) {
    code = e instanceof StatementError ? e.code : String(e);
  }
  ok(code === 'password', 'asks for a password', code);
  code = '';
  try {
    await read(fx.bytes, 'nope');
  } catch (e) {
    code = e instanceof StatementError ? e.code : String(e);
  }
  ok(code === 'bad-password', 'rejects a wrong password', code);
  const st = await read(fx.bytes, '123456');
  ok(sameRows(st, fx) && st.verdict === 'verified', 'reads with the right password');
}

section('8. files that are not bank statements');
for (const [name, bytes, expected] of [
  ['blank page', buildBlankPdf(), 'no-text'],
  ['invoice', buildPlainPdf(['INVOICE 1042', 'Item        Qty   Price', 'Pump        2     1,200.00']), 'no-table'],
  ['credit card', buildPlainPdf(['HDFC Bank Credit Card Statement', 'Total Amount Due 12,000.00', 'Minimum Amount Due 600.00']), 'card'],
  ['not a pdf', new TextEncoder().encode('hello'), 'unreadable'],
]) {
  let code = '';
  try {
    await read(bytes);
  } catch (e) {
    code = e instanceof StatementError ? e.code : String(e);
  }
  ok(code === expected, name, code);
}

section('9. overlapping statements are never counted twice');
{
  const ACC = 1;
  const full = buildStatementPdf();
  const ledgerNet = Math.round((full.closing - full.opening) * 100) / 100;
  const stmt = async slice => ({fx: buildStatementPdf({slice}), st: await read(buildStatementPdf({slice}).bytes)});
  const A = await stmt([0, 25]); // downloaded early in the month
  const B = await stmt([15, 60]); // downloaded later, starting before A ended (10 rows overlap)
  const C = await stmt([25, 60]); // starts exactly where A ended
  const D = await stmt([0, 60]); // the whole month
  ok([A, B, C, D].every(s => s.st.verdict === 'verified'), 'every slice verifies on its own', [A, B, C, D].map(s => s.st.verdict).join());
  const rowsOf = s => s.st.rows;
  const asTx = (rows, accountId = ACC) =>
    rows.map((r, i) => ({id: i + 1, type: r.type, amount: r.amount, desc: r.desc, category: 'Other', date: r.date, accountId, importKey: r.key}));
  const net = list => Math.round(list.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0) * 100) / 100;
  const importInto = (existing, s, accountId = ACC) => {
    const dups = markDuplicatesFn(rowsOf(s), existing, accountId);
    const fresh = rowsOf(s).filter((_, i) => !dups[i]);
    return {dups, merged: [...existing, ...asTx(fresh, accountId)]};
  };

  // A is already imported; the user now imports B
  const afterA = asTx(rowsOf(A));
  const stepB = importInto(afterA, B);
  const exactB = stepB.dups.filter(d => d === 'exact').length;
  ok(exactB === 10 && stepB.dups.every((d, i) => (i < 10 ? d === 'exact' : d === undefined)), 'B: exactly the 10 overlapping rows are skipped', `exact=${exactB}`);
  ok(stepB.merged.length === 60, 'A + B = 60 transactions, no repeats', String(stepB.merged.length));
  ok(new Set(stepB.merged.map(t => t.importKey)).size === 60, 'all fingerprints unique');
  ok(Math.abs(net(stepB.merged) - ledgerNet) < 0.01, 'net movement equals the real month', `${net(stepB.merged)} vs ${ledgerNet}`);

  // The reverse order gives the same result
  const rev = importInto(asTx(rowsOf(B)), A);
  ok(rev.merged.length === 60 && Math.abs(net(rev.merged) - ledgerNet) < 0.01, 'B then A also gives 60 and the same net');

  // A statement that starts exactly where the last one ended
  const stepC = importInto(afterA, C);
  ok(stepC.dups.every(d => d === undefined) && stepC.merged.length === 60, 'adjacent statements: nothing skipped, nothing repeated');

  // The whole month after a part of it
  const stepD = importInto(afterA, D);
  ok(stepD.dups.filter(d => d === 'exact').length === 25 && stepD.merged.length === 60, 'whole month after a part: 25 skipped, 60 total');

  // Importing the same file again
  const again = importInto(stepB.merged, B);
  ok(again.dups.every(d => d === 'exact') && again.merged.length === 60, 'same file twice adds nothing');

  // Entries typed by hand for part of the period
  const typed = rowsOf(C).slice(0, 5).map((r, i) => ({id: 900 + i, type: r.type, amount: r.amount, desc: 'typed', category: 'Other', date: r.date, accountId: ACC}));
  const withTyped = importInto([...afterA, ...typed], C);
  ok(withTyped.dups.filter(d => d === 'similar').length >= 5 && withTyped.dups.filter(d => d === 'exact').length === 0, 'hand-typed entries are recognised', withTyped.dups.slice(0, 6).join());

  // Another account is a separate ledger
  const other = importInto(afterA, B, 2);
  ok(other.dups.every(d => d === undefined), 'a different account is not checked against this one');

  // Hand-typed entries dated a day off from the bank's posting date
  const shift = (iso, n) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const rowsC = rowsOf(C);
  const mk = (id, r, extra = {}) => ({id, type: r.type, amount: r.amount, desc: 'typed', category: 'Other', date: r.date, accountId: ACC, ...extra});
  const early = [0, 1, 2, 3, 4].map(i => mk(800 + i, rowsC[i], {date: shift(rowsC[i].date, i % 2 ? 1 : -1)}));
  const off1 = markDuplicatesFn(rowsC, early, ACC);
  ok(off1.slice(0, 5).every(d => d === 'nearby'), 'entries one day early or late are recognised and labelled as another date', off1.slice(0, 5).join());
  const tooFar = markDuplicatesFn(rowsC, [mk(850, rowsC[0], {date: shift(rowsC[0].date, 2)})], ACC);
  ok(tooFar[0] === undefined, 'two days apart is not treated as the same entry', String(tooFar[0]));
  // The exact date wins over a neighbouring day, and one entry never covers two rows
  const twin = [{...rowsC[0]}, {...rowsC[0], date: shift(rowsC[0].date, 1), key: 'twin'}];
  const pair = markDuplicatesFn(twin, [mk(860, rowsC[0], {date: shift(rowsC[0].date, 1)})], ACC);
  ok(pair.filter(Boolean).length === 1 && pair[1] === 'similar', 'one entry claims one row, preferring the same date', pair.join());
  const wrongKind = markDuplicatesFn(rowsC, [mk(870, rowsC[0], {type: rowsC[0].type === 'income' ? 'expense' : 'income'})], ACC);
  ok(wrongKind[0] === undefined, 'income is never matched with an expense');

  // Transfers between your own accounts: money out of one account, into another
  const out = rowsC.findIndex(r => r.type === 'expense');
  const inn = rowsC.findIndex(r => r.type === 'income');
  const tr = (id, r, from, to, extra = {}) => ({id, type: 'transfer', amount: r.amount, desc: 'Move money', category: 'Transfer', date: r.date, accountId: from, toAccountId: to, ...extra});
  const asSource = markDuplicatesFn(rowsC, [tr(880, rowsC[out], ACC, 2)], ACC);
  ok(asSource[out] === 'transfer', 'a transfer out of this account matches the withdrawal', String(asSource[out]));
  const asTarget = markDuplicatesFn(rowsC, [tr(881, rowsC[inn], 2, ACC)], ACC);
  ok(asTarget[inn] === 'transfer', 'a transfer into this account matches the deposit', String(asTarget[inn]));
  const wrongWay = markDuplicatesFn(rowsC, [tr(882, rowsC[out], 2, ACC)], ACC);
  ok(wrongWay[out] === undefined, 'a transfer into this account never matches a withdrawal');
  const unrelated = markDuplicatesFn(rowsC, [tr(883, rowsC[out], 2, 3)], ACC);
  ok(unrelated[out] === undefined, 'a transfer between two other accounts is ignored');
  const lateTransfer = markDuplicatesFn(rowsC, [tr(884, rowsC[out], ACC, 2, {date: shift(rowsC[out].date, -1)})], ACC);
  ok(lateTransfer[out] === 'transfer', 'a transfer dated a day off is matched too', String(lateTransfer[out]));
  // The same transfer is one entry, but it appears in both accounts' statements: each import may claim it once
  const both = [tr(885, rowsC[out], ACC, 2)];
  const sibling = {...rowsC[out], type: 'income', key: 'other-acct'};
  ok(markDuplicatesFn([sibling], both, 2)[0] === 'transfer', 'the receiving account sees the same transfer as its deposit');
}


section('10. wrong account, missing stretch of days, unmatched overlap');
{
  const ACC = 1;
  const accounts = [
    {id: 1, name: 'HDFC Savings', kind: 'savings', openingBalance: 0},
    {id: 2, name: 'Cash', kind: 'cash', openingBalance: 0},
  ];
  const stmt = async slice => {
    const st = await read(buildStatementPdf({slice}).bytes);
    return st;
  };
  const asTx = (st, accountId = ACC, skip = []) => st.rows.filter((_, i) => !skip.includes(i)).map((r, i) => ({id: i + 1, type: r.type, amount: r.amount, desc: r.desc, category: 'Other', date: r.date, accountId, importKey: r.key}));
  const review = (st, existing, accountId = ACC, extra = {}) => {
    const dups = markDuplicatesFn(st.rows, existing, accountId);
    return reviewImport({rows: st.rows, dups, opening: st.opening, closing: st.closing, accountEnding: st.accountEnding, existing, accounts, account: accounts.find(a => a.id === accountId), formatDate: x => x, ...extra});
  };
  const A = await stmt([0, 25]);
  const B = await stmt([15, 60]);
  const C = await stmt([25, 60]);
  const D = await stmt([0, 60]);
  const late = await stmt([40, 60]); // leaves 25..39 missing after A
  const lead = await stmt([0, 10]); // leaves 10..24 missing before C

  ok(review(A, []).length === 0, 'first import into an account has nothing to compare');
  ok(review(C, asTx(A)).length === 0, 'next statement that continues exactly: no warning', JSON.stringify(review(C, asTx(A))));
  ok(review(A, asTx(C)).length === 0, 'an earlier statement that leads in exactly: no warning', JSON.stringify(review(A, asTx(C))));
  ok(review(B, asTx(A)).length === 0, 'overlapping statement: no warning', JSON.stringify(review(B, asTx(A))));
  ok(review(D, asTx(A)).length === 0, 'whole month after a part: no warning');

  const gapAfter = review(late, asTx(A));
  ok(gapAfter.length === 1 && /does not continue/.test(gapAfter[0].title), 'a missing stretch after the last import is reported', JSON.stringify(gapAfter));
  const gapBefore = review(lead, asTx(C));
  ok(gapBefore.length === 1 && /lead into/.test(gapBefore[0].title), 'a missing stretch before the first import is reported', JSON.stringify(gapBefore));

  const wrong = review(B, asTx(A), 2);
  ok(wrong.some(n => /already in HDFC Savings/.test(n.title)), 'rows already imported into another account are reported', JSON.stringify(wrong));

  const ending = review(A, [], ACC, {account: {...accounts[0], statementEnding: '1111'}});
  ok(ending.length === 1 && /ending 6789/.test(ending[0].title), 'a different account ending is reported', JSON.stringify(ending));
  ok(review(A, [], ACC, {account: {...accounts[0], statementEnding: '6789'}}).length === 0, 'the same account ending is fine');
  const otherOwner = review(A, [], 2, {accounts: [{...accounts[0], statementEnding: '6789'}, accounts[1]], account: accounts[1]});
  ok(otherOwner.length === 1 && /imported into HDFC Savings/.test(otherOwner[0].title), 'an ending already used by another account is reported', JSON.stringify(otherOwner));

  const stray = review(D, asTx(A, ACC, [10]).concat(asTx(C)).map((t, i) => ({...t, id: i + 1})));
  ok(stray.some(n => /match nothing/.test(n.title)), 'rows inside imported dates that match nothing are reported', JSON.stringify(stray));
  ok(review(B, []).length === 0 && review(B, asTx(A).map(t => ({...t, importKey: undefined}))).length === 0, 'typed-in entries alone never trigger the overlap warning');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
