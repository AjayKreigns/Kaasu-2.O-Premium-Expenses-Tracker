export interface Currency {
  code: string;
  label: string;
  locale: string;
}

export const CURRENCIES: Currency[] = [
  {code: 'INR', label: 'Indian rupee (₹)', locale: 'en-IN'},
  {code: 'USD', label: 'US dollar ($)', locale: 'en-US'},
  {code: 'EUR', label: 'Euro (€)', locale: 'en-IE'},
  {code: 'GBP', label: 'Pound sterling (£)', locale: 'en-GB'},
  {code: 'AED', label: 'UAE dirham (AED)', locale: 'en-AE'},
  {code: 'OMR', label: 'Omani rial (OMR)', locale: 'en-OM'},
  {code: 'SAR', label: 'Saudi riyal (SAR)', locale: 'en-SA'},
  {code: 'QAR', label: 'Qatari riyal (QAR)', locale: 'en-QA'},
  {code: 'SGD', label: 'Singapore dollar (S$)', locale: 'en-SG'},
  {code: 'AUD', label: 'Australian dollar (A$)', locale: 'en-AU'},
  {code: 'CAD', label: 'Canadian dollar (CA$)', locale: 'en-CA'},
  {code: 'JPY', label: 'Japanese yen (¥)', locale: 'ja-JP'},
  {code: 'CNY', label: 'Chinese yuan (CN¥)', locale: 'zh-CN'},
  {code: 'CHF', label: 'Swiss franc (CHF)', locale: 'de-CH'},
];

export interface Settings {
  /** ISO code every total is kept in */
  currency: string;
  /** Last exchange rate used per foreign currency, to base currency */
  rates: Record<string, number>;
  /** Minutes of inactivity before the PIN lock returns; 0 = only when the app opens */
  lockMinutes: number;
  /** Notify about bills that are due soon */
  billReminders: boolean;
  /** Offer to add a bank SMS that was just copied */
  clipboardWatch: boolean;
}

export const DEFAULT_SETTINGS: Settings = {currency: 'INR', rates: {}, lockMinutes: 5, billReminders: true, clipboardWatch: false};

const KEY = 'kaasu_settings';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {...DEFAULT_SETTINGS};
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      currency: CURRENCIES.some(c => c.code === parsed.currency) ? (parsed.currency as string) : DEFAULT_SETTINGS.currency,
      rates: parsed.rates && typeof parsed.rates === 'object' ? parsed.rates : {},
      lockMinutes: typeof parsed.lockMinutes === 'number' ? parsed.lockMinutes : DEFAULT_SETTINGS.lockMinutes,
      billReminders: parsed.billReminders !== false,
      clipboardWatch: parsed.clipboardWatch === true,
    };
  } catch {
    return {...DEFAULT_SETTINGS};
  }
}

export function persistSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked */
  }
}
