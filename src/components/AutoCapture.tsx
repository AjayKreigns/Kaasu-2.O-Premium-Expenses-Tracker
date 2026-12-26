import {useEffect, useRef} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {useToast} from '@astryxdesign/core/Toast';
import {useStore} from '../state/store';
import {useCapture} from './QuickAddBar';
import {parseBankMessage} from '../lib/sms';
import {parseQuickEntry, type QuickEntry} from '../lib/quickadd';
import {todayISO} from '../lib/dates';
import {formatMoney} from '../lib/format';

const SEEN_KEY = 'kaasu_clip_seen';
/** A bank alert says what happened to the money; ordinary copied numbers do not. */
const LOOKS_LIKE_ALERT = /\b(debited|credited|spent|paid|received|withdrawn|sent|purchase|purchased|payment of|refund)/i;

const fingerprint = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h);
};

/**
 * Runs in the background of the app shell and turns two things into entries without opening a form:
 * - text shared to the installed app from Android's Share menu (a bank SMS, or "coffee 150")
 * - a bank SMS you just copied, when "Watch the clipboard" is on in Settings
 */
export function AutoCapture() {
  const {isReady, settings, accounts} = useStore();
  const capture = useCapture();
  const showToast = useToast();
  const captureRef = useRef(capture);
  captureRef.current = capture;
  const accountsRef = useRef(accounts);
  accountsRef.current = accounts;

  // Android "Share to Kaasu": the manifest's share target opens the app with ?title=&text=&url=
  useEffect(() => {
    if (!isReady) return;
    const params = new URLSearchParams(window.location.search);
    const shared = ['title', 'text', 'url']
      .map(k => params.get(k))
      .filter(Boolean)
      .join(' ')
      .trim();
    if (!shared) return;
    // Drop the query so a reload does not add the entry twice
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    const bank = parseBankMessage(shared);
    const entry: QuickEntry | null = bank ? {type: bank.type, amount: bank.amount, desc: bank.desc, date: bank.date ?? todayISO()} : parseQuickEntry(shared, accountsRef.current);
    if (entry) void captureRef.current(entry);
    else showToast({body: "Couldn't find an amount in the shared text", type: 'error', uniqueID: 'share-bad'});
  }, [isReady, showToast]);

  // Offer to add a bank SMS that was just copied
  useEffect(() => {
    if (!isReady || !settings.clipboardWatch || !navigator.clipboard?.readText) return;
    const check = async () => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
      try {
        const text = (await navigator.clipboard.readText()).trim();
        if (!text || text.length > 600 || !LOOKS_LIKE_ALERT.test(text)) return;
        const fp = fingerprint(text);
        if (localStorage.getItem(SEEN_KEY) === fp) return;
        const bank = parseBankMessage(text);
        if (!bank) return;
        localStorage.setItem(SEEN_KEY, fp);
        const entry: QuickEntry = {type: bank.type, amount: bank.amount, desc: bank.desc, date: bank.date ?? todayISO()};
        showToast({
          body: `Bank message copied: ${formatMoney(entry.amount)} · ${entry.desc}`,
          uniqueID: 'clip-offer',
          isAutoHide: true,
          autoHideDuration: 15000,
          endContent: <Button label="Add" variant="primary" size="sm" onClick={() => void captureRef.current(entry)} />,
        });
      } catch {
        /* clipboard permission not granted yet, or the page lost focus */
      }
    };
    void check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [isReady, settings.clipboardWatch, showToast]);

  return null;
}
