import type {Category, FlowType, Transaction} from './types';

/** Lower-case, letters and digits only, single spaces. */
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Built-in knowledge of common merchants and words. Each rule names categories in order of preference. */
const RULES: {type: FlowType; words: string[]; to: string[]}[] = [
  {type: 'expense', to: ['Food'], words: ['swiggy', 'zomato', 'dominos', 'pizza', 'burger', 'kfc', 'mcdonalds', 'starbucks', 'cafe', 'coffee', 'tea', 'chai', 'restaurant', 'lunch', 'dinner', 'breakfast', 'biryani', 'snacks', 'dining', 'bakery', 'ice cream']},
  {type: 'expense', to: ['Groceries', 'Food'], words: ['bigbasket', 'blinkit', 'zepto', 'instamart', 'dmart', 'grocery', 'groceries', 'supermarket', 'vegetables', 'fruits', 'milk', 'reliance fresh', 'more retail']},
  {type: 'expense', to: ['Transport'], words: ['uber', 'ola', 'rapido', 'metro', 'bus', 'auto', 'cab', 'taxi', 'irctc', 'train', 'parking', 'toll', 'fastag']},
  {type: 'expense', to: ['Fuel', 'Transport'], words: ['petrol', 'diesel', 'fuel', 'indian oil', 'bharat petroleum', 'hp petrol', 'shell', 'cng']},
  {type: 'expense', to: ['Shopping'], words: ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'clothes', 'shoes', 'shopping', 'mall', 'decathlon', 'ikea']},
  {type: 'expense', to: ['Subscriptions', 'Entertainment', 'Bills'], words: ['netflix', 'spotify', 'hotstar', 'prime video', 'youtube premium', 'icloud', 'google one', 'subscription', 'figma', 'chatgpt', 'adobe', 'notion', 'github']},
  {type: 'expense', to: ['Entertainment'], words: ['movie', 'pvr', 'inox', 'bookmyshow', 'concert', 'gaming', 'steam', 'playstation', 'club', 'party']},
  {type: 'expense', to: ['Bills'], words: ['electricity', 'bescom', 'broadband', 'wifi', 'internet', 'airtel', 'jio', 'recharge', 'gas', 'water bill', 'bill', 'insurance', 'dth', 'postpaid', 'tata power']},
  {type: 'expense', to: ['Rent', 'Bills'], words: ['rent', 'landlord', 'maintenance']},
  {type: 'expense', to: ['Health'], words: ['pharmacy', 'medical', 'apollo', 'doctor', 'hospital', 'clinic', 'medicine', 'medicines', 'dental', 'lab test', 'gym', 'practo', 'pharmeasy']},
  {type: 'expense', to: ['Travel'], words: ['flight', 'hotel', 'makemytrip', 'goibibo', 'airbnb', 'resort', 'trip', 'oyo', 'indigo', 'air india']},
  {type: 'expense', to: ['Education'], words: ['course', 'udemy', 'coursera', 'school', 'tuition', 'college', 'books', 'exam fee']},
  {type: 'income', to: ['Salary'], words: ['salary', 'payroll', 'wages']},
  {type: 'income', to: ['Freelance'], words: ['freelance', 'client', 'invoice', 'consulting']},
  {type: 'income', to: ['Interest', 'Investments'], words: ['interest']},
  {type: 'income', to: ['Investments'], words: ['dividend', 'mutual fund', 'stock', 'sip return']},
  {type: 'income', to: ['Bonus', 'Salary'], words: ['bonus', 'incentive']},
  {type: 'income', to: ['Other'], words: ['refund', 'cashback', 'gift', 'reimbursement']},
];

const hasWord = (text: string, word: string) => (word.length >= 6 ? text.includes(word) : new RegExp(`(^| )${word}( |$)`).test(text));

/**
 * Pick a category for a description. Your own history wins (the same merchant, or a repeated
 * first word), then the built-in merchant list. Returns undefined when nothing fits, so the
 * caller can ask instead of guessing.
 */
export function suggestCategory(desc: string, type: FlowType, history: Transaction[], categories: Category[]): string | undefined {
  const text = normalize(desc);
  if (!text) return undefined;
  const exists = new Set(categories.filter(c => c.kind === type).map(c => c.name));

  // 1. Same description before: newest entry wins
  const rows = history.filter(t => t.type === type && t.category && exists.has(t.category));
  let latest: Transaction | undefined;
  for (const t of rows) {
    if (normalize(t.desc) !== text) continue;
    if (!latest || t.date > latest.date || (t.date === latest.date && (t.id ?? 0) > (latest.id ?? 0))) latest = t;
  }
  if (latest) return latest.category;

  // 2. Same leading word seen at least twice: most common category
  const first = text.split(' ').find(w => w.length >= 3);
  if (first) {
    const counts = new Map<string, number>();
    for (const t of rows) if (normalize(t.desc).split(' ').includes(first)) counts.set(t.category, (counts.get(t.category) ?? 0) + 1);
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best && best[1] >= 2) return best[0];
  }

  // 3. Built-in merchants and words
  for (const rule of RULES) {
    if (rule.type !== type) continue;
    if (rule.words.some(w => hasWord(text, w))) {
      const hit = rule.to.find(name => exists.has(name));
      if (hit) return hit;
    }
  }
  return undefined;
}
