import {useEffect, useMemo, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {HStack} from '@astryxdesign/core/Layout';
import {Button} from '@astryxdesign/core/Button';
import {TextInput} from '@astryxdesign/core/TextInput';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {DateInput} from '@astryxdesign/core/DateInput';
import {Selector} from '@astryxdesign/core/Selector';
import {useToast} from '@astryxdesign/core/Toast';
import type {BillRepeat} from '../lib/types';
import {asISO} from '../lib/types';
import {todayISO} from '../lib/dates';
import {currencySymbol} from '../lib/format';
import {useStore} from '../state/store';

const REPEAT = [
  {value: 'monthly', label: 'Every month'},
  {value: 'weekly', label: 'Every week'},
  {value: 'yearly', label: 'Every year'},
  {value: 'none', label: 'One-time'},
];
const REMIND = [0, 1, 2, 3, 5, 7].map(d => ({value: String(d), label: d === 0 ? 'On the day' : `${d} day${d === 1 ? '' : 's'} before`}));

interface Props {
  isOpen: boolean;
  editId?: number;
  onClose: () => void;
}

export function BillDialog({isOpen, editId, onClose}: Props) {
  const {bills, categories, accounts, defaultAccountId, saveBill} = useStore();
  const showToast = useToast();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [category, setCategory] = useState('');
  const [accountId, setAccountId] = useState('');
  const [due, setDue] = useState(todayISO());
  const [repeat, setRepeat] = useState<BillRepeat>('monthly');
  const [remind, setRemind] = useState('3');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const expenseCats = useMemo(() => categories.filter(c => c.kind === 'expense'), [categories]);

  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    const b = editId != null ? bills.find(x => x.id === editId) : undefined;
    setName(b?.name ?? '');
    setAmount(b?.amount ?? null);
    setCategory(b?.category ?? (expenseCats.find(c => c.name === 'Bills') ? 'Bills' : ''));
    setAccountId(String(b?.accountId ?? defaultAccountId ?? ''));
    setDue(b?.due ?? todayISO());
    setRepeat(b?.repeat ?? 'monthly');
    setRemind(String(b?.remindDays ?? 3));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editId]);

  const submit = async () => {
    setTouched(true);
    if (!name.trim() || !(amount && amount > 0) || !category || !due) return;
    setSaving(true);
    try {
      const existing = editId != null ? bills.find(x => x.id === editId) : undefined;
      await saveBill({
        ...(existing ?? {}),
        ...(editId != null ? {id: editId} : {}),
        name: name.trim(),
        amount,
        category,
        accountId: accountId ? Number(accountId) : undefined,
        due,
        repeat,
        remindDays: Number(remind),
        isPaid: false,
      });
      showToast({body: editId != null ? 'Bill updated' : 'Bill added', uniqueID: 'bill-saved'});
      onClose();
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not save the bill', type: 'error', uniqueID: 'bill-error'});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={460} purpose="form">
      <DialogFrame
        title={editId != null ? 'Edit bill' : 'Add bill'}
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            <Button label={editId != null ? 'Save changes' : 'Add bill'} variant="primary" isLoading={saving} onClick={submit} />
          </>
        }>
        <FormLayout>
          <TextInput label="Bill" value={name} onChange={setName} placeholder="e.g. Electricity" hasAutoFocus isRequired status={touched && !name.trim() ? {type: 'error', message: 'Name the bill'} : undefined} />
          <NumberInput label="Amount" units={currencySymbol()} value={amount} onChange={setAmount} isRequired status={touched && !(amount && amount > 0) ? {type: 'error', message: 'Enter an amount above 0'} : undefined} />
          <HStack gap={3} vAlign="start">
            <Selector
              label="Category"
              value={category || undefined}
              options={expenseCats.map(c => ({value: c.name, label: `${c.icon} ${c.name}`}))}
              onChange={v => setCategory(v ?? '')}
              placeholder="Choose…"
              isRequired
              status={touched && !category ? {type: 'error', message: 'Pick a category'} : undefined}
              width="100%"
            />
            <Selector label="Paid from" value={accountId || undefined} options={accounts.filter(a => !a.isArchived).map(a => ({value: String(a.id), label: a.name}))} onChange={v => setAccountId(v ?? '')} width="100%" />
          </HStack>
          <DateInput label="Next due date" value={due ? asISO(due) : undefined} onChange={v => setDue(v ?? '')} isRequired />
          <HStack gap={3} vAlign="start">
            <Selector label="Repeats" value={repeat} options={REPEAT} onChange={v => setRepeat((v ?? 'monthly') as BillRepeat)} width="100%" />
            <Selector label="Remind me" value={remind} options={REMIND} onChange={v => setRemind(v ?? '3')} width="100%" />
          </HStack>
        </FormLayout>
      </DialogFrame>
    </Dialog>
  );
}
