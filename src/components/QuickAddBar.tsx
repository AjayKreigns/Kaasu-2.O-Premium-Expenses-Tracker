import {useCallback, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {HStack} from '@astryxdesign/core/Layout';
import {TextInput} from '@astryxdesign/core/TextInput';
import {useToast} from '@astryxdesign/core/Toast';
import {useStore} from '../state/store';
import {useUI} from '../state/ui';
import {formatMoney} from '../lib/format';
import {suggestCategory} from '../lib/categorize';
import {parseQuickEntry, type QuickEntry} from '../lib/quickadd';
import type {Transaction} from '../lib/types';
import {nowTime, todayISO} from '../lib/dates';

const LAST_ACCOUNT = 'kaasu_last_account';

/**
 * Save an entry in one step when everything is known (amount, category, account), with Undo and
 * Edit on the toast. When something is missing, or it looks like a duplicate, open the dialog
 * with what was understood already filled in.
 */
export function useCapture() {
  const {transactions, categories, accounts, defaultAccountId, create, remove} = useStore();
  const {openTransaction} = useUI();
  const showToast = useToast();

  return useCallback(
    async (entry: QuickEntry) => {
      const category = suggestCategory(entry.desc, entry.type, transactions, categories);
      const last = Number(localStorage.getItem(LAST_ACCOUNT));
      const lastValid = accounts.find(a => a.id === last && !a.isArchived)?.id;
      const accountId = entry.accountId ?? lastValid ?? defaultAccountId;
      const prefill = {type: entry.type, amount: entry.amount, desc: entry.desc, date: entry.date, category, accountId};

      if (!category || accountId == null || entry.ambiguousAccount) {
        const {accountId: _skip, ...rest} = prefill;
        void _skip;
        openTransaction(undefined, entry.ambiguousAccount ? rest : prefill);
        showToast({body: entry.ambiguousAccount ? 'More than one account matches. Pick the account to finish this entry' : 'Pick a category to finish this entry', uniqueID: 'capture-open'});
        return;
      }
      const dup = transactions.some(t => t.type === entry.type && t.amount === entry.amount && t.date === entry.date && t.desc.trim().toLowerCase() === entry.desc.trim().toLowerCase());
      if (dup) {
        showToast({
          body: `${entry.desc} ${formatMoney(entry.amount)} is already recorded for that day`,
          uniqueID: 'capture-dup',
          isAutoHide: true,
          autoHideDuration: 8000,
          endContent: <Button label="Add anyway" variant="secondary" size="sm" onClick={() => openTransaction(undefined, prefill)} />,
        });
        return;
      }

      const payload: Transaction = {type: entry.type, amount: entry.amount, desc: entry.desc, category, date: entry.date, ...(entry.date === todayISO() ? {time: nowTime()} : {}), accountId, recurring: 'none'};
      const saved = await create(payload);
      const id = saved.id;
      showToast({
        body: `${entry.type === 'income' ? 'Income' : 'Added'} ${formatMoney(entry.amount)} · ${entry.desc} · ${category}`,
        uniqueID: 'capture-saved',
        isAutoHide: true,
        autoHideDuration: 8000,
        endContent: (
          <HStack gap={2}>
            <Button label="Edit" variant="ghost" size="sm" onClick={() => id != null && openTransaction(id)} />
            <Button
              label="Undo"
              variant="secondary"
              size="sm"
              onClick={async () => {
                if (id != null) await remove(id);
                showToast({body: 'Removed', uniqueID: 'capture-undone'});
              }}
            />
          </HStack>
        ),
      });
    },
    [transactions, categories, accounts, defaultAccountId, create, remove, openTransaction, showToast],
  );
}

/** One line in the sidebar: type "coffee 150 yesterday" and press Enter. */
export function QuickAddBar() {
  const {accounts} = useStore();
  const capture = useCapture();
  const showToast = useToast();
  const [text, setText] = useState('');

  const submit = async () => {
    if (!text.trim()) return;
    const entry = parseQuickEntry(text, accounts);
    if (!entry) {
      showToast({body: 'Add an amount, like "coffee 150 yesterday"', type: 'error', uniqueID: 'quick-bad'});
      return;
    }
    setText('');
    await capture(entry);
  };

  return <TextInput label="Quick add" isLabelHidden size="sm" placeholder="Quick add: coffee 150 ⏎" value={text} onChange={setText} onEnter={submit} />;
}
