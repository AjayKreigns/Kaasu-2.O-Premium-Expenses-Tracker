const KEY = 'kaasu_pin';
const enc = new TextEncoder();

interface StoredPin {
  salt: string;
  hash: string;
}

const toHex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const fromHex = (h: string) => Uint8Array.from(h.match(/.{2}/g) ?? [], x => parseInt(x, 16));

async function derive(pin: string, salt: Uint8Array): Promise<string> {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', salt: salt as BufferSource, iterations: 150000, hash: 'SHA-256'}, base, 256);
  return toHex(bits);
}

export const hasPin = () => {
  try {
    return !!localStorage.getItem(KEY);
  } catch {
    return false;
  }
};

export async function setPin(pin: string): Promise<void> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const stored: StoredPin = {salt: toHex(salt.buffer as ArrayBuffer), hash: await derive(pin, salt)};
  localStorage.setItem(KEY, JSON.stringify(stored));
}

export async function verifyPin(pin: string): Promise<boolean> {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as StoredPin | null;
    if (!stored) return true;
    return (await derive(pin, fromHex(stored.salt))) === stored.hash;
  } catch {
    return false;
  }
}

export const clearPin = () => localStorage.removeItem(KEY);
