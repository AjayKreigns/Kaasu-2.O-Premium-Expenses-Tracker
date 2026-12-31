export type FlowType = 'income' | 'expense';
/** A transfer moves money between two accounts and is never counted as income or spending. */
export type TxType = FlowType | 'transfer';
export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface Transaction {
  id?: number;
  type: TxType;
  /** Amount in the base currency (what every total and chart uses) */
  amount: number;
  desc: string;
  category: string;
  /** Local calendar date, YYYY-MM-DD */
  date: string;
  /** Local time of day, HH:mm (24-hour). Missing on entries that only know a date, such as bank-statement rows. */
  time?: string;
  recurring?: Recurrence;
  lastRecurringDate?: string;
  /** Account the money moved in/out of; for transfers this is the source */
  accountId?: number;
  /** Transfers only: destination account */
  toAccountId?: number;
  notes?: string;
  tags?: string[];
  /** Receipt photo, resized JPEG data URL */
  receipt?: string;
  /** Fingerprint of a bank-statement row, so importing the same statement twice adds nothing */
  importKey?: string;
  /** Foreign-currency entries: the amount as paid, its currency and the rate to the base currency */
  currency?: string;
  origAmount?: number;
  rate?: number;
}

export type Budgets = Record<string, number>;

export type AccountKind = 'cash' | 'bank' | 'savings' | 'credit_card' | 'investment' | 'loan';

export interface Account {
  id?: number;
  name: string;
  kind: AccountKind;
  /** Balance before the first recorded transaction. Negative for a credit card or loan you owe. */
  openingBalance: number;
  isArchived?: boolean;
  /** Last four digits of the bank account its statements were imported from, to catch a statement going into the wrong account */
  statementEnding?: string;
}

export const ACCOUNT_KINDS: {value: AccountKind; label: string}[] = [
  {value: 'bank', label: 'Bank account'},
  {value: 'cash', label: 'Cash'},
  {value: 'savings', label: 'Savings'},
  {value: 'credit_card', label: 'Credit card'},
  {value: 'investment', label: 'Investment'},
  {value: 'loan', label: 'Loan'},
];

export interface Category {
  /** `${kind}:${name}` */
  key: string;
  name: string;
  kind: FlowType;
  icon: string;
  /** Index into the chart colour palette */
  color: number;
}

export const categoryKey = (kind: FlowType, name: string) => `${kind}:${name}`;

export interface Goal {
  id?: number;
  name: string;
  target: number;
  saved: number;
  targetDate?: string;
  icon: string;
  createdAt: string;
  contributions: {date: string; amount: number}[];
}

export type InvestmentKind = 'stocks' | 'mutual_fund' | 'sip' | 'fd' | 'bonds' | 'gold' | 'crypto' | 'retirement' | 'real_estate' | 'other';

export const INVESTMENT_KINDS: {value: InvestmentKind; label: string; icon: string}[] = [
  {value: 'stocks', label: 'Stocks & ETFs', icon: '📈'},
  {value: 'mutual_fund', label: 'Mutual funds', icon: '🧺'},
  {value: 'sip', label: 'SIP', icon: '🔁'},
  {value: 'fd', label: 'Fixed / recurring deposit', icon: '🏦'},
  {value: 'bonds', label: 'Bonds', icon: '📜'},
  {value: 'gold', label: 'Gold & silver', icon: '🪙'},
  {value: 'crypto', label: 'Crypto', icon: '₿'},
  {value: 'retirement', label: 'PPF / EPF / NPS', icon: '🛡️'},
  {value: 'real_estate', label: 'Real estate', icon: '🏠'},
  {value: 'other', label: 'Other', icon: '💼'},
];

/** One holding: what you put in and what it is worth now. Tracked on its own; it does not move account balances. */
export interface Investment {
  id?: number;
  name: string;
  kind: InvestmentKind;
  /** Total money put in so far */
  invested: number;
  /** What it is worth today */
  currentValue: number;
  /** Shares, units or grams, when you want to track them */
  units?: number;
  /** When you first put money in, YYYY-MM-DD */
  startDate: string;
  /** Deposits and bonds: when it matures, YYYY-MM-DD */
  maturityDate?: string;
  notes?: string;
  /** When the value was last updated, YYYY-MM-DD */
  updatedAt: string;
  /** Every value update, oldest first, so a trend can be drawn. `invested` is what had been put in at that point. */
  history: {date: string; value: number; invested?: number}[];
}

export type BillRepeat = 'none' | 'weekly' | 'monthly' | 'yearly';

export interface Bill {
  id?: number;
  name: string;
  amount: number;
  category: string;
  accountId?: number;
  /** Next due date, YYYY-MM-DD */
  due: string;
  repeat: BillRepeat;
  /** Remind this many days before the due date */
  remindDays: number;
  lastPaid?: string;
  /** One-off bills that were paid stay in the list as paid */
  isPaid?: boolean;
}

export const EXPENSE_CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Entertainment', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Investments', 'Other'];

export const DEFAULT_ICONS: Record<string, string> = {
  Food: '🍽️',
  Transport: '🚌',
  Shopping: '🛍️',
  Bills: '🧾',
  Entertainment: '🎬',
  Other: '📦',
  Salary: '💼',
  Freelance: '💻',
  Business: '🏪',
  Investments: '📈',
};

export const ICON_CHOICES = [
  '🍽️', '☕', '🛒', '🚌', '⛽', '🏠', '🧾', '💡', '📱', '🎬', '🎮', '🛍️', '👕', '💊', '🏥', '🎓',
  '✈️', '🎁', '🐶', '💇', '🏋️', '📦', '💼', '💻', '🏪', '📈', '💰', '🏦', '🎯', '🚗', '🏖️', '💍',
];

export const COLOR_CHOICES = [
  {value: 0, label: 'Blue'},
  {value: 1, label: 'Orange'},
  {value: 2, label: 'Green'},
  {value: 3, label: 'Purple'},
  {value: 4, label: 'Pink'},
  {value: 5, label: 'Teal'},
  {value: 6, label: 'Red'},
  {value: 7, label: 'Indigo'},
  {value: 8, label: 'Cyan'},
  {value: 9, label: 'Brown'},
];

export const defaultCategories = (): Category[] => [
  ...EXPENSE_CATEGORIES.map((name, i) => ({key: categoryKey('expense', name), name, kind: 'expense' as const, icon: DEFAULT_ICONS[name], color: i % 10})),
  ...INCOME_CATEGORIES.map((name, i) => ({key: categoryKey('income', name), name, kind: 'income' as const, icon: DEFAULT_ICONS[name], color: (i + 2) % 10})),
];

export type RangeKey = 'current_month' | '30' | '90' | '365' | 'all' | 'custom';

export interface DateRange {
  key: RangeKey;
  /** Used when key === 'custom' (YYYY-MM-DD) */
  start?: string;
  end?: string;
}

export const RANGE_OPTIONS: {value: RangeKey; label: string}[] = [
  {value: 'current_month', label: 'This month'},
  {value: '30', label: 'Last 30 days'},
  {value: '90', label: 'Last 90 days'},
  {value: '365', label: 'Last 365 days'},
  {value: 'all', label: 'All time'},
  {value: 'custom', label: 'Custom range'},
];

/** Same template-literal type Astryx's date inputs expect. */
export type ISODate = `${number}${number}${number}${number}-${number}${number}-${number}${number}`;
export const asISO = (s: string): ISODate => s as ISODate;
