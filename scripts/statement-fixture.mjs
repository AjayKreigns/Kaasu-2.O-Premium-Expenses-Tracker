// Builds synthetic bank-statement PDFs that imitate the layout of an HDFC savings account statement
// (Date | Narration | Chq./Ref.No. | Value Dt | Withdrawal Amt. | Deposit Amt. | Closing Balance),
// with wrapped narrations, a page break with a repeated header, a footer and a summary block.
// These are NOT real statements: they exist so the parser can be tested without anyone's bank data.
import {jsPDF} from 'jspdf';

const POOL = [
  {n: 'UPI-SWIGGY-SWIGGYUPI@YBL-YESB0YBLUPI-409112345678-PAYMENT FROM PHONE', t: 'd', a: [120, 640], desc: 'Swiggy'},
  {n: 'UPI-ZOMATO-ZOMATO@HDFCBANK-HDFC0000001-409155512345-ORDER PAYMENT', t: 'd', a: [180, 900], desc: 'Zomato'},
  {n: 'POS 416021XXXXXX1234 BIGBASKET', t: 'd', a: [800, 3400], desc: 'Bigbasket'},
  {n: 'UPI-RAJESH KUMAR-9876543210@PAYTM-HDFC0001234-409198765432-RENT', t: 'd', a: [18000, 18000], desc: 'Rajesh Kumar'},
  {n: 'NEFT CR-SBIN0000123-ABC CORP LTD-IFLUIDS ENGINEERING-SBIN24123456789', t: 'c', a: [50000, 85000], desc: 'NEFT from Abc Corp Ltd'},
  {n: 'ATW-416021XXXXXX1234-S1BN001-MUMBAI', t: 'd', a: [2000, 5000], desc: 'ATM withdrawal'},
  {n: 'IMPS-412345678901-PRIYA SHARMA-ICIC-XXXXXXXXXXX1234-GIFT', t: 'd', a: [1000, 2500], desc: 'IMPS to Priya Sharma'},
  {n: 'ACH D- TP ACH ZERODHA-123456', t: 'd', a: [5000, 5000], desc: 'Tp Ach Zerodha'},
  {n: 'UPI-AMAZON PAY-AMAZONPAY@APL-UTIB0000001-409177700001-PAY FOR GOODS AND SERVICES', t: 'd', a: [299, 4100], desc: 'Amazon Pay'},
  {n: 'CHQ DEPOSIT - CLG', t: 'c', a: [7000, 12000], desc: 'Cheque deposit'},
  {n: 'UPI-UBER INDIA-UBER.PAYMENT@HDFCBANK-HDFC0000002-409133300077-RIDE', t: 'd', a: [90, 560], desc: 'Uber India'},
];

const fmt = n => {
  // Indian digit grouping: 1,24,550.00
  const [i, d] = n.toFixed(2).split('.');
  const last3 = i.slice(-3);
  const rest = i.slice(0, -3);
  return (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' : '') + last3 + '.' + d;
};
const ddmmyy = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(2)}`;
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function wrap(text, width, mode = 'char') {
  const out = [];
  if (mode === 'word') {
    let line = '';
    for (const w of text.split(/(?<=-)|\s+/)) {
      const next = line ? (line.endsWith('-') ? line + w : line + ' ' + w) : w;
      if (next.length > width && line) {
        out.push(line);
        line = w;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  }
  for (let i = 0; i < text.length; i += width) out.push(text.slice(i, i + width));
  return out;
}

export function makeRows(count = 60, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  let bal = 125000;
  const opening = bal;
  const day = new Date(2024, 3, 1);
  const rows = [];
  for (let i = 0; i < count; i++) {
    const p = POOL[Math.floor(rnd() * POOL.length)];
    const lo = p.a[0];
    const hi = p.a[1];
    const amount = Math.round((lo + rnd() * (hi - lo)) * 100) / 100;
    if (p.t === 'd' && amount > bal) continue;
    bal = Math.round((bal + (p.t === 'c' ? amount : -amount)) * 100) / 100;
    day.setDate(day.getDate() + Math.floor(rnd() * 2));
    const rrn = String(Math.floor(rnd() * 1e12)).padStart(12, '0');
    rows.push({
      date: new Date(day),
      type: p.t === 'c' ? 'income' : 'expense',
      amount,
      balance: bal,
      narration: p.n,
      ref: '0000' + rrn,
      desc: p.desc,
    });
  }
  return {rows, opening, closing: bal};
}

/**
 * opts: swapRow (put this row's amount in the wrong column), dropRow (leave this row out of the PDF
 * but keep the balances), newestFirst, noSummary, password, align ('right'|'left'|'center' for amounts)
 */
export function buildStatementPdf(opts = {}) {
  // opts.slice = [from, to): a statement that covers only part of the same underlying ledger, like
  // one downloaded mid-month. Opening/closing balances and the summary follow the slice.
  const ledger = makeRows(opts.count ?? 60);
  const [from, to] = opts.slice ?? [0, ledger.rows.length];
  const rows = ledger.rows.slice(from, to);
  const opening = from === 0 ? ledger.opening : ledger.rows[from - 1].balance;
  const closing = rows[rows.length - 1].balance;
  const doc = new jsPDF({unit: 'pt', format: 'a4', ...(opts.password ? {encryption: {userPassword: opts.password, ownerPassword: opts.password + 'x', userPermissions: ['print']}} : {})});
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);

  const X = {date: 28, narr: 62, ref: 222, val: 290, wd: 335, dep: 410, bal: 480};
  const R = {wd: 395, dep: 465, bal: 545};
  const align = opts.align ?? 'right';
  const amountText = (txt, col) => {
    if (align === 'right') doc.text(txt, R[col], y, {align: 'right'});
    else if (align === 'left') doc.text(txt, X[col], y);
    else doc.text(txt, (X[col] + R[col]) / 2, y, {align: 'center'});
  };

  let y = 0;
  let page = 1;
  const pageHead = () => {
    doc.setFont('helvetica', 'bold');
    doc.text('HDFC BANK LIMITED', 28, 40);
    doc.setFont('helvetica', 'normal');
    doc.text(`Page No .: ${page}`, 520, 40);
    doc.text('Statement of account', 28, 52);
    if (page === 1) {
      doc.text('MR TEST CUSTOMER', 28, 70);
      doc.text('12 SAMPLE ROAD, TEST CITY 400001', 28, 80);
      doc.text('Account No : 50100123456789      Account Branch : TEST CITY', 28, 96);
      doc.text('Statement From : 01/04/2024  To : 30/06/2024', 28, 106);
    }
    y = page === 1 ? 135 : 75;
    doc.setFont('helvetica', 'bold');
    doc.text('Date', X.date, y);
    doc.text('Narration', X.narr, y);
    doc.text('Chq./Ref.No.', X.ref, y);
    doc.text('Value Dt', X.val, y);
    if (opts.twoLineHeader) {
      doc.text('Withdrawal', X.wd, y);
      doc.text('Deposit', X.dep, y);
      doc.text('Closing', X.bal, y);
      y += 8;
      doc.text('Amt.', X.wd, y);
      doc.text('Amt.', X.dep, y);
      doc.text('Balance', X.bal, y);
    } else {
      doc.text('Withdrawal Amt.', X.wd, y);
      doc.text('Deposit Amt.', X.dep, y);
      doc.text('Closing Balance', X.bal, y);
    }
    doc.setFont('helvetica', 'normal');
    y += 14;
  };
  const pageFoot = () => {
    doc.text('HDFC BANK LIMITED', 28, 800);
    doc.text('*Closing balance includes funds earmarked for hold and uncleared funds', 28, 810);
  };

  pageHead();
  const ordered = opts.newestFirst ? [...rows].reverse() : rows;
  ordered.forEach((r, idxOrdered) => {
    const idx = opts.newestFirst ? rows.length - 1 - idxOrdered : idxOrdered;
    if (opts.dropRow === idx) return;
    const lines = wrap(r.narration, 38, opts.wrapMode);
    const need = lines.length * 9 + 3;
    if (y + need > 770) {
      pageFoot();
      doc.addPage();
      page++;
      pageHead();
    }
    const rowY = y;
    doc.text(ddmmyy(r.date), X.date, y);
    lines.forEach((ln, k) => doc.text(ln, X.narr, y + k * 9));
    doc.text(r.ref, X.ref, y);
    doc.text(ddmmyy(r.date), X.val, y);
    const wrong = opts.swapRow === idx;
    const col = (r.type === 'expense') !== wrong ? 'wd' : 'dep';
    amountText(fmt(r.amount), col);
    amountText(fmt(r.balance), 'bal');
    y = rowY + lines.length * 9 + 3;
  });

  if (!opts.noSummary) {
    y += 30;
    doc.setFont('helvetica', 'bold');
    doc.text('STATEMENT SUMMARY :-', 28, y);
    doc.setFont('helvetica', 'normal');
    y += 12;
    ['Opening Balance', 'Dr Count', 'Cr Count', 'Debits', 'Credits', 'Closing Bal'].forEach((h, i) => doc.text(h, 28 + i * 85, y));
    y += 12;
    const dr = rows.filter(r => r.type === 'expense');
    const cr = rows.filter(r => r.type === 'income');
    const sum = list => Math.round(list.reduce((a, r) => a + r.amount, 0) * 100) / 100;
    [fmt(opening), String(dr.length), String(cr.length), fmt(sum(dr)), fmt(sum(cr)), fmt(closing)].forEach((v, i) => doc.text(v, 28 + i * 85, y));
    y += 24;
    doc.text('Generated On: 30/06/2024    This is a computer generated statement and does not require signature.', 28, y);
  }
  pageFoot();

  return {
    bytes: new Uint8Array(doc.output('arraybuffer')),
    rows: rows.map(r => ({...r, iso: iso(r.date)})),
    opening,
    closing,
    pages: page,
  };
}

/** A PDF with text that is not a statement. */
export function buildPlainPdf(lines) {
  const doc = new jsPDF({unit: 'pt', format: 'a4'});
  lines.forEach((l, i) => doc.text(l, 40, 60 + i * 14));
  return new Uint8Array(doc.output('arraybuffer'));
}

export function buildBlankPdf() {
  const doc = new jsPDF({unit: 'pt', format: 'a4'});
  return new Uint8Array(doc.output('arraybuffer'));
}
