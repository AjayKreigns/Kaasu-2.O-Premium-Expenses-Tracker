import {createContext, useContext} from 'react';
import type {TxType} from '../lib/types';

/** Values to pre-fill when opening the transaction dialog for a new entry. */
export interface TxPrefill {
  type?: TxType;
  amount?: number;
  desc?: string;
  category?: string;
  date?: string;
  accountId?: number;
  toAccountId?: number;
}

export interface UIActions {
  openTransaction: (id?: number, prefill?: TxPrefill) => void;
  openBudgets: () => void;
  openImport: () => void;
  /** Import transactions from a bank statement PDF */
  openStatementImport: () => void;
  /** Show the PIN screen right away (no-op without a PIN) */
  lockNow: () => void;
}

export const UIContext = createContext<UIActions | null>(null);

export function useUI(): UIActions {
  const ctx = useContext(UIContext);
  if (!ctx) throw new Error('useUI must be used inside the app shell');
  return ctx;
}
