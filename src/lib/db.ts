import type {Account, Bill, Budgets, Category, FlowType, Goal, Investment, Transaction} from './types';
import {SAMPLE_TAG, type SampleBundle, type SampleManifest} from './sample';
import {EXPENSE_CATEGORIES, INCOME_CATEGORIES, categoryKey, defaultCategories} from './types';

// Same database name as the original Kaasu so existing user data keeps working.
// v3 adds categories, accounts, goals, bills and a small meta store; v4 adds investments. Old stores are untouched.
const DB_NAME = 'KaasuDB';
const DB_VERSION = 4;

export interface DataSnapshot {
  transactions: Transaction[];
  budgets: Budgets;
  categories: Category[];
  accounts: Account[];
  goals: Goal[];
  bills: Bill[];
  investments: Investment[];
}

type StoreName = 'expenses' | 'budgets' | 'categories' | 'accounts' | 'goals' | 'bills' | 'investments' | 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => reject(req.error ?? new Error('Error opening DB'));
      req.onsuccess = () => resolve(req.result);
      req.onupgradeneeded = () => {
        const db = req.result;
        const make = (name: string, options: IDBObjectStoreParameters) => {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, options);
        };
        make('expenses', {keyPath: 'id', autoIncrement: true});
        make('budgets', {keyPath: 'category'});
        make('categories', {keyPath: 'key'});
        make('accounts', {keyPath: 'id', autoIncrement: true});
        make('goals', {keyPath: 'id', autoIncrement: true});
        make('bills', {keyPath: 'id', autoIncrement: true});
        make('investments', {keyPath: 'id', autoIncrement: true});
        make('meta', {keyPath: 'key'});
      };
    });
  }
  return dbPromise;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });

const request = <T,>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const hueFor = (name: string) => [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % 10;

/**
 * First-run setup and light migration, safe to run on every load:
 * - default categories on a fresh database
 * - a default account, and every older transaction assigned to it
 * - a category record for every category name that transactions use (old data, imports)
 */
async function bootstrap(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['expenses', 'categories', 'accounts'], 'readwrite');
  const expenses = tx.objectStore('expenses');
  const categories = tx.objectStore('categories');
  const accounts = tx.objectStore('accounts');

  const [catList, accList, txList] = await Promise.all([
    request<Category[]>(categories.getAll()),
    request<Account[]>(accounts.getAll()),
    request<Transaction[]>(expenses.getAll()),
  ]);

  const known = new Set(catList.map(c => c.key));
  if (catList.length === 0) {
    defaultCategories().forEach(c => {
      categories.put(c);
      known.add(c.key);
    });
  }

  let defaultAccount = accList.filter(a => !a.isArchived)[0]?.id ?? accList[0]?.id;
  if (accList.length === 0) {
    defaultAccount = (await request(accounts.add({name: 'Cash & Bank', kind: 'bank', openingBalance: 0} satisfies Account))) as number;
  }

  for (const t of txList) {
    let changed = false;
    // Entries from before types existed had no `type`
    if (!t.type) {
      t.type = INCOME_CATEGORIES.includes(t.category) && !EXPENSE_CATEGORIES.includes(t.category) ? 'income' : 'expense';
      changed = true;
    }
    if (t.accountId == null && defaultAccount != null) {
      t.accountId = defaultAccount;
      changed = true;
    }
    if (t.type !== 'transfer') {
      const key = categoryKey(t.type, t.category);
      if (!known.has(key)) {
        categories.put({key, name: t.category, kind: t.type, icon: '📦', color: hueFor(t.category)} satisfies Category);
        known.add(key);
      }
    }
    if (changed) expenses.put(t);
  }
  await done(tx);
}

/**
 * Read everything. The bootstrap option (on by default) first repairs and migrates the data, which scans every transaction in a
 * write transaction: needed at startup and after bulk changes, wasted after an ordinary single edit.
 */
export async function loadAll({bootstrap: repair = true}: {bootstrap?: boolean} = {}): Promise<DataSnapshot> {
  if (repair) await bootstrap();
  const db = await openDB();
  const names = ['expenses', 'budgets', 'categories', 'accounts', 'goals', 'bills', 'investments'] as const;
  const tx = db.transaction([...names], 'readonly');
  const [rawTx, rawBudgets, categories, accounts, goals, bills, investments] = await Promise.all([
    request<Transaction[]>(tx.objectStore('expenses').getAll()),
    request<{category: string; amount: number}[]>(tx.objectStore('budgets').getAll()),
    request<Category[]>(tx.objectStore('categories').getAll()),
    request<Account[]>(tx.objectStore('accounts').getAll()),
    request<Goal[]>(tx.objectStore('goals').getAll()),
    request<Bill[]>(tx.objectStore('bills').getAll()),
    request<Investment[]>(tx.objectStore('investments').getAll()),
  ]);

  // Newest first: by date, then by time of day (entries without a time sort last within their day), then id
  const transactions = rawTx.sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '') || (b.id ?? 0) - (a.id ?? 0));
  const budgets: Budgets = {};
  categories.filter(c => c.kind === 'expense').forEach(c => (budgets[c.name] = 0));
  rawBudgets.forEach(b => (budgets[b.category] = b.amount));

  categories.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  investments.sort((a, b) => b.currentValue - a.currentValue);
  return {transactions, budgets, categories, accounts, goals, bills, investments};
}

// ---------- transactions ----------

/** Save one transaction and return its id (new rows get the next auto id). */
export async function saveTransaction(t: Transaction): Promise<number> {
  const db = await openDB();
  const tx = db.transaction('expenses', 'readwrite');
  const store = tx.objectStore('expenses');
  const req = t.id != null ? store.put(t) : store.add(t);
  await done(tx);
  return req.result as number;
}

/** Put many transactions, keeping their ids (used by Undo and bulk edits). */
export async function putTransactions(list: Transaction[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('expenses', 'readwrite');
  const store = tx.objectStore('expenses');
  list.forEach(t => store.put(t));
  await done(tx);
}

export async function removeTransactions(ids: number[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('expenses', 'readwrite');
  const store = tx.objectStore('expenses');
  ids.forEach(id => store.delete(id));
  await done(tx);
}

export async function clearTransactions(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('expenses', 'readwrite');
  tx.objectStore('expenses').clear();
  await done(tx);
}

/** Replace every transaction in ONE transaction: on any failure nothing changes. */
export async function replaceTransactions(list: Transaction[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('expenses', 'readwrite');
  const store = tx.objectStore('expenses');
  store.clear();
  list.forEach(t => {
    const {id: _id, ...rest} = t; // fresh auto-increment ids avoid duplicate-key failures
    void _id;
    store.add(rest);
  });
  await done(tx);
}

/**
 * Read, decide and write in ONE readwrite transaction. IndexedDB runs such transactions one at a
 * time, so a second call (React StrictMode, another tab) sees the updated anchors and adds nothing.
 * Returns how many entries were generated.
 */
export async function applyRecurringAtomic(
  compute: (all: Transaction[]) => {toAdd: Transaction[]; anchors: Transaction[]},
): Promise<number> {
  const db = await openDB();
  const tx = db.transaction('expenses', 'readwrite');
  const store = tx.objectStore('expenses');
  const all = await request<Transaction[]>(store.getAll());
  const {toAdd, anchors} = compute(all);
  toAdd.forEach(t => store.add(t));
  anchors.forEach(t => store.put(t));
  await done(tx);
  return toAdd.length;
}

// ---------- budgets ----------

export async function saveBudgets(budgets: Budgets): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('budgets', 'readwrite');
  const store = tx.objectStore('budgets');
  store.clear();
  Object.entries(budgets).forEach(([category, amount]) => store.put({category, amount}));
  await done(tx);
}

// ---------- accounts / goals / bills / categories ----------

type Keyed = 'accounts' | 'goals' | 'bills' | 'categories' | 'investments';

export async function putItem<T>(store: Keyed, value: T): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  const v = value as {id?: number};
  if (store !== 'categories' && v.id == null) os.add(value);
  else os.put(value);
  await done(tx);
}

export async function deleteItem(store: Keyed, key: IDBValidKey): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await done(tx);
}

/** Rename a category everywhere it is used (transactions, budgets, bills) in one transaction. */
export async function renameCategory(kind: FlowType, oldName: string, newName: string, icon: string, color: number): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['categories', 'expenses', 'budgets', 'bills'], 'readwrite');
  const categories = tx.objectStore('categories');
  const expenses = tx.objectStore('expenses');
  const budgets = tx.objectStore('budgets');
  const bills = tx.objectStore('bills');

  if (oldName !== newName) {
    categories.delete(categoryKey(kind, oldName));
    const list = await request<Transaction[]>(expenses.getAll());
    list.filter(t => t.type === kind && t.category === oldName).forEach(t => expenses.put({...t, category: newName}));
    if (kind === 'expense') {
      const b = await request<{category: string; amount: number}[]>(budgets.getAll());
      const old = b.find(x => x.category === oldName);
      if (old) {
        budgets.delete(oldName);
        budgets.put({category: newName, amount: old.amount});
      }
      const bl = await request<Bill[]>(bills.getAll());
      bl.filter(x => x.category === oldName).forEach(x => bills.put({...x, category: newName}));
    }
  }
  categories.put({key: categoryKey(kind, newName), name: newName, kind, icon, color} satisfies Category);
  await done(tx);
}

/** Delete a category; transactions that used it move to "Other". */
export async function deleteCategory(kind: FlowType, name: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['categories', 'expenses', 'budgets', 'bills'], 'readwrite');
  const categories = tx.objectStore('categories');
  const expenses = tx.objectStore('expenses');
  categories.delete(categoryKey(kind, name));
  if (!(await request(categories.get(categoryKey(kind, 'Other'))))) {
    categories.put({key: categoryKey(kind, 'Other'), name: 'Other', kind, icon: '📦', color: hueFor('Other')} satisfies Category);
  }
  const list = await request<Transaction[]>(expenses.getAll());
  list.filter(t => t.type === kind && t.category === name).forEach(t => expenses.put({...t, category: 'Other'}));
  if (kind === 'expense') {
    tx.objectStore('budgets').delete(name);
    const bills = tx.objectStore('bills');
    (await request<Bill[]>(bills.getAll())).filter(b => b.category === name).forEach(b => bills.put({...b, category: 'Other'}));
  }
  await done(tx);
}

/** Delete an account that has no transactions yet; callers check that first. */
export async function deleteAccount(id: number): Promise<void> {
  await deleteItem('accounts', id);
}

// ---------- backup / restore ----------

export async function readSnapshot(): Promise<DataSnapshot> {
  return loadAll();
}

/** Replace the whole database with a snapshot, ids kept so references between records survive. */
export async function restoreSnapshot(s: DataSnapshot): Promise<void> {
  const db = await openDB();
  const names = ['expenses', 'budgets', 'categories', 'accounts', 'goals', 'bills', 'investments'] as const;
  const tx = db.transaction([...names], 'readwrite');
  names.forEach(n => tx.objectStore(n).clear());
  s.transactions.forEach(t => tx.objectStore('expenses').put(t));
  Object.entries(s.budgets).forEach(([category, amount]) => tx.objectStore('budgets').put({category, amount}));
  s.categories.forEach(c => tx.objectStore('categories').put(c));
  s.accounts.forEach(a => tx.objectStore('accounts').put(a));
  s.goals.forEach(g => tx.objectStore('goals').put(g));
  s.bills.forEach(b => tx.objectStore('bills').put(b));
  (s.investments ?? []).forEach(i => tx.objectStore('investments').put(i));
  await done(tx);
}

// ---------- meta (e.g. the auto-backup folder handle) ----------

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await openDB();
  const tx = db.transaction('meta' satisfies StoreName, 'readonly');
  const row = await request<{key: string; value: T} | undefined>(tx.objectStore('meta').get(key));
  return row?.value;
}

export async function setMeta<T>(key: string, value: T | undefined): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('meta', 'readwrite');
  if (value === undefined) tx.objectStore('meta').delete(key);
  else tx.objectStore('meta').put({key, value});
  await done(tx);
}

// ---------- sample data ----------

const SAMPLE_META = 'sampleManifest';

export const getSampleManifest = () => getMeta<SampleManifest>(SAMPLE_META);

/**
 * Add the sample bundle next to whatever is already stored, in ONE transaction. Existing categories
 * and budgets are left alone. What was created is remembered so it can be removed again.
 */
export async function addSampleData(bundle: SampleBundle): Promise<SampleManifest> {
  const db = await openDB();
  const tx = db.transaction(['expenses', 'budgets', 'categories', 'accounts', 'goals', 'bills', 'investments', 'meta'], 'readwrite');
  const accounts = tx.objectStore('accounts');
  const investmentIds: number[] = [];
  const manifest: SampleManifest = {accountIds: [], goalIds: [], billIds: [], investmentIds, categoryKeys: [], budgetKeys: []};

  const accountIds: number[] = [];
  for (const a of bundle.accounts) {
    const id = (await request(accounts.add(a))) as number;
    accountIds.push(id);
    manifest.accountIds.push(id);
  }

  const categories = tx.objectStore('categories');
  const known = new Set((await request<Category[]>(categories.getAll())).map(c => c.key));
  for (const c of bundle.categories) {
    if (known.has(c.key)) continue;
    categories.put(c);
    manifest.categoryKeys.push(c.key);
  }

  const budgets = tx.objectStore('budgets');
  const haveBudget = new Set((await request<{category: string}[]>(budgets.getAll())).map(b => b.category));
  for (const [category, amount] of Object.entries(bundle.budgets)) {
    if (haveBudget.has(category)) continue;
    budgets.put({category, amount});
    manifest.budgetKeys.push(category);
  }

  for (const g of bundle.goals) manifest.goalIds.push((await request(tx.objectStore('goals').add(g))) as number);
  for (const i of bundle.investments) investmentIds.push((await request(tx.objectStore('investments').add(i))) as number);
  for (const {account, ...b} of bundle.bills) {
    manifest.billIds.push((await request(tx.objectStore('bills').add({...b, accountId: accountIds[account]} satisfies Bill))) as number);
  }

  const expenses = tx.objectStore('expenses');
  for (const {account, toAccount, ...t} of bundle.transactions) {
    expenses.add({...t, accountId: accountIds[account], ...(toAccount != null ? {toAccountId: accountIds[toAccount]} : {})} satisfies Transaction);
  }

  tx.objectStore('meta').put({key: SAMPLE_META, value: manifest});
  await done(tx);
  return manifest;
}

/** Delete exactly what addSampleData created: tagged transactions, its accounts, goals, bills, categories and budgets. */
export async function removeSampleData(manifest: SampleManifest): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['expenses', 'budgets', 'categories', 'accounts', 'goals', 'bills', 'investments', 'meta'], 'readwrite');
  const expenses = tx.objectStore('expenses');
  for (const t of await request<Transaction[]>(expenses.getAll())) {
    const onSampleAccount = manifest.accountIds.includes(t.accountId ?? -1) || manifest.accountIds.includes(t.toAccountId ?? -1);
    if (t.id != null && (t.tags?.includes(SAMPLE_TAG) || onSampleAccount)) expenses.delete(t.id);
  }
  manifest.accountIds.forEach(id => tx.objectStore('accounts').delete(id));
  manifest.goalIds.forEach(id => tx.objectStore('goals').delete(id));
  manifest.billIds.forEach(id => tx.objectStore('bills').delete(id));
  // Sample data saved before investments existed has no investmentIds
  (manifest.investmentIds ?? []).forEach(id => tx.objectStore('investments').delete(id));
  manifest.budgetKeys.forEach(k => tx.objectStore('budgets').delete(k));
  // Keep a category if something real still uses it
  const left = await request<Transaction[]>(expenses.getAll());
  const used = new Set(left.flatMap(t => (t.type === 'transfer' ? [] : [categoryKey(t.type, t.category)])));
  manifest.categoryKeys.filter(k => !used.has(k)).forEach(k => tx.objectStore('categories').delete(k));
  tx.objectStore('meta').delete(SAMPLE_META);
  await done(tx);
}
