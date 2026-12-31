import type {Account, AccountKind, Bill, Budgets, Category, Goal, Investment, Transaction} from './types';
import {categoryKey} from './types';
import {toLocalISO} from './dates';

/** Marks every sample transaction so it can be found, filtered and removed again. */
export const SAMPLE_TAG = 'sample';

/** What a sample load created, kept so "Remove sample data" deletes exactly that. */
export interface SampleManifest {
  accountIds: number[];
  goalIds: number[];
  billIds: number[];
  /** Missing in sample data that was loaded before investments existed */
  investmentIds?: number[];
  categoryKeys: string[];
  budgetKeys: string[];
}

type SampleTx = Omit<Transaction, 'accountId' | 'toAccountId'> & {account: number; toAccount?: number};
type SampleBill = Omit<Bill, 'accountId'> & {account: number};

export interface SampleBundle {
  accounts: Account[];
  categories: Category[];
  budgets: Budgets;
  goals: Goal[];
  bills: SampleBill[];
  investments: Investment[];
  transactions: SampleTx[];
}

// Account indexes used below
const HDFC = 0;
const CASH = 1;
const EMERGENCY = 2;
const CARD = 3;
const FUNDS = 4;
const LOAN = 5;

/** Small deterministic generator so the sample looks the same every time. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** A tiny receipt-like picture, so the receipt field has something to show. */
function sampleReceipt(title: string, lines: [string, string][]): string | undefined {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 120 + lines.length * 34;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#222';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(title, 20, 40);
    ctx.font = '16px monospace';
    ctx.fillText('SAMPLE RECEIPT', 20, 66);
    lines.forEach(([label, price], i) => {
      ctx.fillText(label, 20, 104 + i * 34);
      ctx.fillText(price, 250, 104 + i * 34);
    });
    return canvas.toDataURL('image/jpeg', 0.7);
  } catch {
    return undefined;
  }
}

const expenseCat = (name: string, icon: string, color: number): Category => ({key: categoryKey('expense', name), name, kind: 'expense', icon, color});
const incomeCat = (name: string, icon: string, color: number): Category => ({key: categoryKey('income', name), name, kind: 'income', icon, color});

export function buildSample(now = new Date()): SampleBundle {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const rand = rng(42);
  // Times come from their own generator so adding them never changes the amounts above
  const timeRand = rng(7);
  const between = (lo: number, hi: number) => Math.round((lo + rand() * (hi - lo)) / 10) * 10;
  const pick = <T,>(items: T[]) => items[Math.floor(rand() * items.length)];

  /** Date `monthsAgo` months back on `day`, or undefined if it lies in the future. */
  const on = (monthsAgo: number, day: number): string | undefined => {
    const first = new Date(today.getFullYear(), today.getMonth() - monthsAgo, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const d = new Date(first.getFullYear(), first.getMonth(), Math.min(day, last));
    return d > today ? undefined : toLocalISO(d);
  };
  const inDays = (n: number) => toLocalISO(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));

  const accounts: Account[] = [
    {name: 'HDFC Savings', kind: 'bank' satisfies AccountKind, openingBalance: 80000},
    {name: 'Cash Wallet', kind: 'cash', openingBalance: 3000},
    {name: 'Emergency Fund', kind: 'savings', openingBalance: 100000},
    {name: 'ICICI Credit Card', kind: 'credit_card', openingBalance: 0},
    {name: 'Mutual Funds', kind: 'investment', openingBalance: 150000},
    {name: 'Car Loan', kind: 'loan', openingBalance: -250000},
  ];

  const categories: Category[] = [
    expenseCat('Groceries', '🛒', 2),
    expenseCat('Rent', '🏠', 7),
    expenseCat('Fuel', '⛽', 9),
    expenseCat('Health', '💊', 6),
    expenseCat('Subscriptions', '📱', 3),
    expenseCat('Travel', '✈️', 8),
    expenseCat('Education', '🎓', 5),
    incomeCat('Interest', '🏦', 5),
    incomeCat('Bonus', '🎁', 4),
  ];

  const tx: SampleTx[] = [];
  const add = (monthsAgo: number, day: number, t: Omit<SampleTx, 'date'>) => {
    const date = on(monthsAgo, day);
    if (!date) return;
    const salary = t.category === 'Salary';
    const hour = salary ? 9 : t.type === 'transfer' ? 10 + Math.floor(timeRand() * 4) : 8 + Math.floor(timeRand() * 14);
    const minute = salary ? 30 : Math.floor(timeRand() * 12) * 5;
    const time = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    tx.push({...t, date, time: t.time ?? time, tags: [...(t.tags ?? []), SAMPLE_TAG]});
  };

  for (let m = 5; m >= 0; m--) {
    // Income
    add(m, 1, {type: 'income', amount: 85000, desc: 'Monthly salary', category: 'Salary', account: HDFC, notes: 'Credited by employer', tags: ['payroll']});
    if (m === 3) add(m, 15, {type: 'income', amount: 25000, desc: 'Performance bonus', category: 'Bonus', account: HDFC, tags: ['bonus']});
    if (m % 2 === 0) add(m, 12, {type: 'income', amount: between(12000, 18000), desc: 'Freelance website project', category: 'Freelance', account: HDFC, notes: 'Invoice paid by client', tags: ['client']});
    if (m >= 1) add(m, 28, {type: 'income', amount: between(1100, 1400), desc: 'Savings interest', category: 'Interest', account: EMERGENCY});
    if (m === 1) add(m, 20, {type: 'income', amount: 4200, desc: 'Dividend payout', category: 'Investments', account: FUNDS, tags: ['dividend']});

    // Fixed costs
    add(m, 3, {type: 'expense', amount: 22000, desc: 'House rent', category: 'Rent', account: HDFC, notes: 'Paid to landlord by bank transfer', tags: ['home']});
    add(m, 8, {type: 'expense', amount: between(1800, 2600), desc: 'Electricity bill', category: 'Bills', account: HDFC, tags: ['home']});
    add(m, 10, {type: 'expense', amount: 999, desc: 'Broadband', category: 'Bills', account: HDFC, tags: ['home']});
    add(m, 5, {type: 'expense', amount: 649, desc: 'Netflix', category: 'Subscriptions', account: CARD});
    add(m, 7, {type: 'expense', amount: 119, desc: 'Spotify', category: 'Subscriptions', account: CARD});

    // Everyday spending
    [4, 11, 18, 25].forEach(d => add(m, d, {type: 'expense', amount: between(1400, 2900), desc: pick(['BigBasket order', 'Supermarket', 'Vegetables and fruit', 'DMart']), category: 'Groceries', account: pick([HDFC, CARD]), tags: ['home']}));
    [6, 20].forEach(d => add(m, d, {type: 'expense', amount: between(1500, 2200), desc: 'Petrol', category: 'Fuel', account: pick([CARD, CASH]), tags: ['car']}));
    [2, 9, 14, 21, 27].forEach(d => add(m, d, {type: 'expense', amount: between(250, 900), desc: pick(['Zomato', 'Swiggy', 'Dinner out', 'Coffee shop', 'Lunch with team']), category: 'Food', account: pick([CARD, CASH, HDFC]), tags: [pick(['dining', 'work lunch', 'weekend'])]}));
    [5, 15, 24].forEach(d => add(m, d, {type: 'expense', amount: between(80, 480), desc: pick(['Uber', 'Metro card top-up', 'Auto rickshaw']), category: 'Transport', account: pick([CASH, CARD])}));
    add(m, 16, {type: 'expense', amount: between(900, 4500), desc: pick(['Amazon', 'Clothes', 'Shoes', 'Home decor']), category: 'Shopping', account: CARD, tags: ['online']});
    add(m, 22, {type: 'expense', amount: between(400, 1200), desc: pick(['Movie night', 'Concert tickets', 'Gaming top-up']), category: 'Entertainment', account: CARD, tags: ['weekend']});
    if (m % 2 === 1) add(m, 19, {type: 'expense', amount: between(300, 1800), desc: pick(['Pharmacy', 'Doctor consultation', 'Dental check-up']), category: 'Health', account: HDFC, tags: ['health']});

    // Moving money around (never counted as spending or income)
    add(m, 2, {type: 'transfer', amount: 10000, desc: 'Monthly savings', category: 'Transfer', account: HDFC, toAccount: EMERGENCY, notes: 'Pay yourself first'});
    add(m, 5, {type: 'transfer', amount: 5000, desc: 'Mutual fund SIP', category: 'Transfer', account: HDFC, toAccount: FUNDS, tags: ['sip']});
    add(m, 9, {type: 'transfer', amount: 12000, desc: 'Car loan EMI', category: 'Transfer', account: HDFC, toAccount: LOAN, tags: ['emi']});
    add(m, 28, {type: 'transfer', amount: between(14000, 18000), desc: 'Credit card payment', category: 'Transfer', account: HDFC, toAccount: CARD});
    if (m % 2 === 0) add(m, 1, {type: 'transfer', amount: 5000, desc: 'ATM withdrawal', category: 'Transfer', account: HDFC, toAccount: CASH});
  }

  // One-off entries that exercise the other fields
  add(4, 14, {type: 'expense', amount: 3999, desc: 'Online course', category: 'Education', account: CARD, notes: 'Data analysis certificate', tags: ['learning']});
  add(2, 8, {
    type: 'expense',
    amount: 9800,
    desc: 'Flight tickets to Goa',
    category: 'Travel',
    account: CARD,
    notes: 'Return flights for the long weekend',
    tags: ['goa trip', 'travel'],
    receipt: sampleReceipt('AIR TICKETS', [['Flight x2', '9,800'], ['Taxes incl.', '0']]),
  });
  add(2, 10, {type: 'expense', amount: 6400, desc: 'Beach resort stay', category: 'Travel', account: CARD, notes: '2 nights', tags: ['goa trip', 'travel']});
  add(1, 6, {type: 'expense', amount: 1252.5, desc: 'Figma subscription', category: 'Subscriptions', account: CARD, notes: 'Billed in US dollars', tags: ['work'], currency: 'USD', origAmount: 15, rate: 83.5});
  add(1, 13, {
    type: 'expense',
    amount: 2850,
    desc: 'Birthday dinner',
    category: 'Food',
    account: CARD,
    notes: 'Dinner for six',
    tags: ['family', 'celebration'],
    receipt: sampleReceipt('SPICE GARDEN', [['Starters', '850'], ['Main course', '1,600'], ['Dessert', '400']]),
  });

  // The latest rent entry repeats every month, so "Repeats" and the recurring flow are populated.
  const rents = tx.filter(t => t.desc === 'House rent');
  const latestRent = rents[rents.length - 1];
  if (latestRent) {
    latestRent.recurring = 'monthly';
    latestRent.lastRecurringDate = latestRent.date;
  }

  const budgets: Budgets = {
    Food: 6000,
    Groceries: 10000,
    Transport: 2000,
    Shopping: 5000,
    Entertainment: 2500,
    Bills: 4000,
    Rent: 22000,
    Fuel: 4000,
    Subscriptions: 1500,
    Health: 2000,
  };

  const goals: Goal[] = [
    {
      name: 'Emergency fund',
      target: 300000,
      saved: 105000,
      targetDate: inDays(540),
      icon: '🏦',
      createdAt: on(5, 1) ?? inDays(-150),
      contributions: [
        {date: on(5, 2) ?? inDays(-150), amount: 35000},
        {date: on(3, 2) ?? inDays(-90), amount: 40000},
        {date: on(1, 2) ?? inDays(-30), amount: 30000},
      ],
    },
    {
      name: 'Goa trip',
      target: 60000,
      saved: 42000,
      targetDate: inDays(75),
      icon: '🏖️',
      createdAt: on(3, 1) ?? inDays(-90),
      contributions: [
        {date: on(3, 10) ?? inDays(-80), amount: 20000},
        {date: on(1, 10) ?? inDays(-20), amount: 22000},
      ],
    },
    {
      name: 'New laptop',
      target: 90000,
      saved: 90000,
      icon: '💻',
      createdAt: on(5, 5) ?? inDays(-140),
      contributions: [
        {date: on(5, 6) ?? inDays(-140), amount: 50000},
        {date: on(2, 6) ?? inDays(-60), amount: 40000},
      ],
    },
    {
      name: 'Home down payment',
      target: 1500000,
      saved: 210000,
      targetDate: inDays(1095),
      icon: '🏠',
      createdAt: on(5, 1) ?? inDays(-150),
      contributions: [
        {date: on(4, 3) ?? inDays(-120), amount: 110000},
        {date: on(0, 3) ?? inDays(-20), amount: 100000},
      ],
    },
  ];

  const bills: SampleBill[] = [
    {name: 'Credit card bill', amount: 14200, category: 'Bills', account: HDFC, due: inDays(-2), repeat: 'monthly', remindDays: 3},
    {name: 'Phone recharge', amount: 599, category: 'Bills', account: HDFC, due: inDays(0), repeat: 'monthly', remindDays: 1},
    {name: 'Electricity', amount: 2100, category: 'Bills', account: HDFC, due: inDays(4), repeat: 'monthly', remindDays: 3},
    {name: 'House rent', amount: 22000, category: 'Rent', account: HDFC, due: inDays(9), repeat: 'monthly', remindDays: 5},
    {name: 'Broadband', amount: 999, category: 'Bills', account: HDFC, due: inDays(14), repeat: 'monthly', remindDays: 2},
    {name: 'Car insurance', amount: 18500, category: 'Bills', account: CARD, due: inDays(62), repeat: 'yearly', remindDays: 14},
    {name: 'Weekly cleaning service', amount: 700, category: 'Other', account: CASH, due: inDays(3), repeat: 'weekly', remindDays: 1},
    {name: 'Gym joining fee', amount: 3500, category: 'Health', account: HDFC, due: inDays(-12), repeat: 'none', remindDays: 2, isPaid: true, lastPaid: inDays(-12)},
  ];

  const investments: Investment[] = [
    {
      name: 'Nifty 50 index fund',
      kind: 'mutual_fund',
      invested: 120000,
      currentValue: 139400,
      units: 812.5,
      startDate: on(5, 4) ?? inDays(-150),
      notes: 'Monthly SIP of 20,000, started in the first month of the sample',
      updatedAt: inDays(-2),
      history: [
        {date: on(5, 28) ?? inDays(-150), value: 20600, invested: 20000},
        {date: on(4, 28) ?? inDays(-120), value: 42100, invested: 40000},
        {date: on(3, 28) ?? inDays(-90), value: 60800, invested: 60000},
        {date: on(2, 28) ?? inDays(-60), value: 78200, invested: 80000},
        {date: on(1, 28) ?? inDays(-30), value: 103500, invested: 100000},
        {date: inDays(-2), value: 139400, invested: 120000},
      ],
    },
    {
      name: 'Reliance Industries',
      kind: 'stocks',
      invested: 48000,
      currentValue: 44100,
      units: 16,
      startDate: on(4, 9) ?? inDays(-120),
      updatedAt: inDays(-1),
      history: [
        {date: on(4, 9) ?? inDays(-120), value: 48000, invested: 48000},
        {date: on(3, 9) ?? inDays(-90), value: 49300, invested: 48000},
        {date: on(2, 9) ?? inDays(-60), value: 50200, invested: 48000},
        {date: on(1, 9) ?? inDays(-30), value: 46800, invested: 48000},
        {date: inDays(-1), value: 44100, invested: 48000},
      ],
    },
    {
      name: 'HDFC fixed deposit',
      kind: 'fd',
      invested: 200000,
      currentValue: 208600,
      startDate: on(5, 12) ?? inDays(-150),
      maturityDate: inDays(580),
      notes: '7.1% a year, interest paid at maturity',
      updatedAt: inDays(-10),
      history: [
        {date: on(5, 12) ?? inDays(-150), value: 200000, invested: 200000},
        {date: on(3, 12) ?? inDays(-90), value: 203500, invested: 200000},
        {date: on(1, 12) ?? inDays(-30), value: 207100, invested: 200000},
        {date: inDays(-10), value: 208600, invested: 200000},
      ],
    },
    {
      name: 'Sovereign gold bond',
      kind: 'gold',
      invested: 62000,
      currentValue: 71350,
      units: 10,
      startDate: on(5, 20) ?? inDays(-140),
      maturityDate: inDays(2400),
      notes: '10 grams',
      updatedAt: inDays(-4),
      history: [
        {date: on(5, 20) ?? inDays(-140), value: 62000, invested: 62000},
        {date: on(3, 20) ?? inDays(-80), value: 66400, invested: 62000},
        {date: on(1, 20) ?? inDays(-20), value: 69900, invested: 62000},
        {date: inDays(-4), value: 71350, invested: 62000},
      ],
    },
    {
      name: 'PPF account',
      kind: 'retirement',
      invested: 90000,
      currentValue: 96300,
      startDate: on(5, 2) ?? inDays(-150),
      updatedAt: inDays(-20),
      history: [
        {date: on(5, 2) ?? inDays(-150), value: 90000, invested: 90000},
        {date: on(3, 2) ?? inDays(-90), value: 93100, invested: 90000},
        {date: inDays(-20), value: 96300, invested: 90000},
      ],
    },
  ];

  return {accounts, categories, budgets, goals, bills, investments, transactions: tx};
}
