import type {DataSnapshot} from './db';
import {loadSettings, persistSettings, type Settings} from './settings';

export interface BackupFile {
  app: 'kaasu';
  version: 3;
  exportedAt: string;
  data: DataSnapshot;
  settings: Settings;
}

export interface EncryptedBackup {
  app: 'kaasu';
  encrypted: true;
  v: 1;
  salt: string;
  iv: string;
  cipher: string;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

const toB64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  bytes.forEach(b => (s += String.fromCharCode(b)));
  return btoa(s);
};
const fromB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function keyFrom(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name: 'PBKDF2', salt: salt as BufferSource, iterations: 250000, hash: 'SHA-256'},
    base,
    {name: 'AES-GCM', length: 256},
    false,
    ['encrypt', 'decrypt'],
  );
}

export const makeBackup = (data: DataSnapshot): BackupFile => ({
  app: 'kaasu',
  version: 3,
  exportedAt: new Date().toISOString(),
  data,
  settings: loadSettings(),
});

export async function encryptBackup(backup: BackupFile, password: string): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt);
  const cipher = await crypto.subtle.encrypt({name: 'AES-GCM', iv: iv as BufferSource}, key, enc.encode(JSON.stringify(backup)));
  return {app: 'kaasu', encrypted: true, v: 1, salt: toB64(salt), iv: toB64(iv), cipher: toB64(cipher)};
}

export class WrongPasswordError extends Error {}

export async function decryptBackup(file: EncryptedBackup, password: string): Promise<BackupFile> {
  try {
    const key = await keyFrom(password, fromB64(file.salt));
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: fromB64(file.iv) as BufferSource}, key, fromB64(file.cipher) as BufferSource);
    return JSON.parse(dec.decode(plain)) as BackupFile;
  } catch {
    throw new WrongPasswordError('Wrong password, or the file is damaged');
  }
}

export const isEncrypted = (x: unknown): x is EncryptedBackup => !!x && typeof x === 'object' && (x as EncryptedBackup).encrypted === true && (x as EncryptedBackup).app === 'kaasu';

/** Check the shape of a decoded backup so a bad file can never wipe the database. */
export function validateBackup(x: unknown): BackupFile {
  const b = x as Partial<BackupFile> | null;
  const d = b?.data as Partial<DataSnapshot> | undefined;
  if (!b || b.app !== 'kaasu' || !d || !Array.isArray(d.transactions) || !Array.isArray(d.accounts) || !Array.isArray(d.categories)) {
    throw new Error('This is not a Kaasu backup file');
  }
  const okTx = d.transactions.every(t => t && (t.type === 'income' || t.type === 'expense' || t.type === 'transfer') && isFinite(Number(t.amount)) && typeof t.date === 'string');
  if (!okTx) throw new Error('The backup contains damaged transactions');
  return {
    app: 'kaasu',
    version: 3,
    exportedAt: String(b.exportedAt ?? ''),
    data: {
      transactions: d.transactions,
      budgets: (d.budgets ?? {}) as DataSnapshot['budgets'],
      categories: d.categories,
      accounts: d.accounts,
      goals: Array.isArray(d.goals) ? d.goals : [],
      bills: Array.isArray(d.bills) ? d.bills : [],
      investments: Array.isArray(d.investments) ? d.investments : [],
    },
    settings: loadSettingsFrom(b.settings),
  };
}

function loadSettingsFrom(s: unknown): Settings {
  const base = loadSettings();
  if (!s || typeof s !== 'object') return base;
  return {...base, ...(s as Partial<Settings>)};
}

export function applyBackupSettings(s: Settings) {
  persistSettings(s);
}

export function downloadText(filename: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], {type}));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const backupFileName = (encrypted: boolean) => `kaasu-backup-${new Date().toISOString().slice(0, 10)}${encrypted ? '-encrypted' : ''}.json`;
