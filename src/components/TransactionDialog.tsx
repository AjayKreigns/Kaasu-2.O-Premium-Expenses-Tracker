import {useEffect, useMemo, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Button} from '@astryxdesign/core/Button';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {TextInput} from '@astryxdesign/core/TextInput';
import {TextArea} from '@astryxdesign/core/TextArea';
import {Selector} from '@astryxdesign/core/Selector';
import {DateInput} from '@astryxdesign/core/DateInput';
import {TimeInput, type ISOTimeString} from '@astryxdesign/core/TimeInput';
import {FileInput} from '@astryxdesign/core/FileInput';
import {Thumbnail} from '@astryxdesign/core/Thumbnail';
import {Banner} from '@astryxdesign/core/Banner';
import {Text} from '@astryxdesign/core/Text';
import {useToast} from '@astryxdesign/core/Toast';
import {ArrowDownLeftIcon, ArrowUpRightIcon, ArrowsRightLeftIcon, ChatBubbleLeftEllipsisIcon, ChevronDownIcon, ChevronUpIcon} from '@heroicons/react/24/outline';
import {Icon} from '@astryxdesign/core/Icon';
import type {Recurrence, Transaction, TxType} from '../lib/types';
import {asISO} from '../lib/types';
import {nowTime, todayISO} from '../lib/dates';
import {CURRENCIES} from '../lib/settings';
import {currencySymbol, formatMoney} from '../lib/format';
import {resizeImage} from '../lib/image';
import {parseBankMessage} from '../lib/sms';
import {suggestCategory as pickCategory} from '../lib/categorize';
import {useStore, requestReminderPermission} from '../state/store';
import type {TxPrefill} from '../state/ui';

interface Draft {
  type: TxType;
  amount: number | null;
  desc: string;
  category: string;
  date: string;
  /** HH:mm, or '' when the entry has no time */
  time: string;
  recurring: Recurrence;
  accountId: string;
  toAccountId: string;
  notes: string;
  tags: string;
  receipt?: string;
  currency: string;
  rate: number | null;
}

const RECURRENCE = [
  {value: 'none', label: 'One-time'},
  {value: 'daily', label: 'Every day'},
  {value: 'weekly', label: 'Every week'},
  {value: 'monthly', label: 'Every month'},
];

const parseTags = (s: string) => [...new Set(s.split(/[,#\n]/).map(t => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
const round2 = (n: number) => Math.round(n * 100) / 100;
const LAST_ACCOUNT = 'kaasu_last_account';

interface Props {
  isOpen: boolean;
  /** Transaction id to edit; undefined adds a new one */
  editId?: number;
  prefill?: TxPrefill;
  onClose: () => void;
}

export function TransactionDialog({isOpen, editId, prefill, onClose}: Props) {
  const {transactions, expenses, accounts, categories, settings, defaultAccountId, save, updateSettings} = useStore();
  const showToast = useToast();
  const base = settings.currency;

  const blank = (): Draft => {
    const last = Number(localStorage.getItem(LAST_ACCOUNT));
    const valid = accounts.find(a => a.id === last && !a.isArchived)?.id ?? defaultAccountId;
    return {
      type: 'expense',
      amount: null,
      desc: '',
      category: '',
      date: todayISO(),
      time: nowTime(),
      recurring: 'none',
      accountId: valid != null ? String(valid) : '',
      toAccountId: '',
      notes: '',
      tags: '',
      currency: base,
      rate: null,
    };
  };

  const [draft, setDraft] = useState<Draft>(blank);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showSms, setShowSms] = useState(false);
  const [sms, setSms] = useState('');
  const [smsError, setSmsError] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Load the transaction being edited (or reset) each time the dialog opens
  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    setShowSms(false);
    setSms('');
    setSmsError(false);
    const existing = editId != null ? transactions.find(e => e.id === editId) : undefined;
    if (existing) {
      const foreign = !!existing.currency && existing.currency !== base && existing.origAmount != null;
      setDraft({
        type: existing.type,
        amount: foreign ? (existing.origAmount ?? existing.amount) : existing.amount,
        desc: existing.desc === 'N/A' ? '' : existing.desc,
        category: existing.category,
        date: existing.date,
        time: existing.time ?? '',
        recurring: existing.recurring ?? 'none',
        accountId: existing.accountId != null ? String(existing.accountId) : '',
        toAccountId: existing.toAccountId != null ? String(existing.toAccountId) : '',
        notes: existing.notes ?? '',
        tags: (existing.tags ?? []).join(', '),
        receipt: existing.receipt,
        currency: foreign ? (existing.currency as string) : base,
        rate: foreign ? (existing.rate ?? null) : null,
      });
      setShowMore(!!(existing.notes || existing.tags?.length || existing.receipt || foreign));
    } else {
      const b = blank();
      setDraft({
        ...b,
        ...(prefill?.type ? {type: prefill.type} : {}),
        ...(prefill?.amount != null ? {amount: prefill.amount} : {}),
        ...(prefill?.desc != null ? {desc: prefill.desc} : {}),
        ...(prefill?.category ? {category: prefill.category} : {}),
        ...(prefill?.date ? {date: prefill.date} : {}),
        // A time of day only makes sense when the entry is for today; an earlier date starts without one
        ...(prefill?.date && prefill.date !== todayISO() ? {time: ''} : {}),
        ...(prefill?.accountId != null ? {accountId: String(prefill.accountId)} : {}),
        ...(prefill?.toAccountId != null ? {toAccountId: String(prefill.toAccountId)} : {}),
      });
      setShowMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editId]);

  const isTransfer = draft.type === 'transfer';
  const isForeign = !isTransfer && draft.currency !== base;
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(d => ({...d, [key]: value}));

  const categoryOptions = useMemo(
    () =>
      categories
        .filter(c => c.kind === draft.type)
        .map(c => ({value: c.name, label: `${c.icon} ${c.name}`})),
    [categories, draft.type],
  );
  const accountOptions = useMemo(
    () =>
      accounts
        .filter(a => !a.isArchived || String(a.id) === draft.accountId || String(a.id) === draft.toAccountId)
        .map(a => ({value: String(a.id), label: a.name})),
    [accounts, draft.accountId, draft.toAccountId],
  );

  // Smart suggestion: reuse the category of the latest entry with the same description
  const suggestCategory = () => {
    const needle = draft.desc.trim().toLowerCase();
    if (!needle || draft.category || draft.type === 'transfer') return;
    const guess = pickCategory(needle, draft.type, expenses, categories);
    if (guess) set('category', guess);
  };

  const fillFromSms = () => {
    const parsed = parseBankMessage(sms);
    if (!parsed) {
      setSmsError(true);
      return;
    }
    setSmsError(false);
    setDraft(d => ({
      ...d,
      type: parsed.type,
      amount: parsed.amount,
      desc: parsed.desc,
      date: parsed.date ?? d.date,
      category: pickCategory(parsed.desc, parsed.type, expenses, categories) ?? '',
      currency: base,
    }));
    setShowSms(false);
    showToast({body: 'Filled from the message. Check it and pick a category.', uniqueID: 'sms-filled'});
  };

  const attachPhoto = async (picked: File | File[] | null) => {
    const f = Array.isArray(picked) ? picked[0] : picked;
    if (!f) return;
    setPhotoBusy(true);
    try {
      set('receipt', await resizeImage(f));
    } catch {
      showToast({body: 'Could not read that image', type: 'error', uniqueID: 'img-error'});
    } finally {
      setPhotoBusy(false);
    }
  };

  const amountError = touched && !(draft.amount && draft.amount > 0);
  const categoryError = touched && !isTransfer && !draft.category;
  const dateError = touched && !draft.date;
  const accountError = touched && !draft.accountId;
  const toError = touched && isTransfer && (!draft.toAccountId || draft.toAccountId === draft.accountId);
  const rateError = touched && isForeign && !(draft.rate && draft.rate > 0);
  const baseAmount = isForeign && draft.amount && draft.rate ? round2(draft.amount * draft.rate) : null;

  const submit = async () => {
    setTouched(true);
    if (!(draft.amount && draft.amount > 0) || !draft.date || !draft.accountId) return;
    if (!isTransfer && !draft.category) return;
    if (isTransfer && (!draft.toAccountId || draft.toAccountId === draft.accountId)) return;
    if (isForeign && !(draft.rate && draft.rate > 0)) return;
    setSaving(true);
    try {
      const tags = parseTags(draft.tags);
      const accountId = Number(draft.accountId);
      const amount = isForeign ? round2((draft.amount ?? 0) * (draft.rate ?? 0)) : draft.amount;
      const payload: Transaction = {
        ...(editId != null ? {id: editId} : {}),
        type: draft.type,
        amount,
        desc: draft.desc.trim() || (isTransfer ? 'Transfer' : 'N/A'),
        category: isTransfer ? 'Transfer' : draft.category,
        date: draft.date,
        ...(draft.time ? {time: draft.time} : {}),
        recurring: isTransfer ? 'none' : draft.recurring,
        lastRecurringDate: draft.date,
        accountId,
        ...(isTransfer ? {toAccountId: Number(draft.toAccountId)} : {}),
        ...(draft.notes.trim() ? {notes: draft.notes.trim()} : {}),
        ...(tags.length ? {tags} : {}),
        ...(draft.receipt ? {receipt: draft.receipt} : {}),
        ...(isForeign ? {currency: draft.currency, origAmount: draft.amount ?? 0, rate: draft.rate ?? 0} : {}),
      };
      await save(payload);
      localStorage.setItem(LAST_ACCOUNT, String(accountId));
      if (isForeign && draft.rate) updateSettings({rates: {...settings.rates, [draft.currency]: draft.rate}});
      requestReminderPermission();
      showToast({body: editId != null ? 'Transaction updated' : isTransfer ? 'Transfer recorded' : 'Transaction added', uniqueID: 'tx-saved'});
      onClose();
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not save the transaction', type: 'error', uniqueID: 'tx-error'});
    } finally {
      setSaving(false);
    }
  };

  const onCurrency = (code: string | undefined) => {
    const c = code ?? base;
    setDraft(d => ({...d, currency: c, rate: c === base ? null : (settings.rates[c] ?? d.rate)}));
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={500} purpose="form">
      <DialogFrame
        title={editId != null ? 'Edit transaction' : isTransfer ? 'Transfer money' : 'Add transaction'}
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            <Button label={editId != null ? 'Save changes' : isTransfer ? 'Transfer' : 'Add transaction'} variant="primary" isLoading={saving} onClick={submit} />
          </>
        }>
        <VStack gap={5}>
          <SegmentedControl
            label="Transaction type"
            layout="fill"
            value={draft.type}
            onChange={v => setDraft(d => ({...d, type: v as TxType, category: '', currency: v === 'transfer' ? base : d.currency}))}>
            <SegmentedControlItem value="expense" label="Expense" icon={<Icon icon={ArrowUpRightIcon} size="sm" />} />
            <SegmentedControlItem value="income" label="Income" icon={<Icon icon={ArrowDownLeftIcon} size="sm" />} />
            <SegmentedControlItem value="transfer" label="Transfer" icon={<Icon icon={ArrowsRightLeftIcon} size="sm" />} />
          </SegmentedControl>

          {editId == null && !isTransfer ? (
            <VStack gap={2}>
              <Button
                label={showSms ? 'Hide bank message' : 'Fill from a bank SMS'}
                variant="ghost"
                size="sm"
                icon={<Icon icon={ChatBubbleLeftEllipsisIcon} />}
                onClick={() => setShowSms(s => !s)}
              />
              {showSms ? (
                <VStack gap={2}>
                  <TextArea
                    label="Bank or UPI message"
                    description="Paste the SMS. Kaasu reads the amount, debit or credit, and the merchant. Nothing leaves your device."
                    value={sms}
                    onChange={setSms}
                    rows={3}
                    placeholder="Rs.450.00 debited from A/c XX1234 on 12-03-26 to SWIGGY. UPI Ref 6123…"
                  />
                  {smsError ? <Banner status="warning" title="No amount found" description="The message needs an amount like Rs 450 or INR 450." /> : null}
                  <HStack hAlign="end">
                    <Button label="Fill the form" variant="secondary" size="sm" isDisabled={!sms.trim()} onClick={fillFromSms} />
                  </HStack>
                </VStack>
              ) : null}
            </VStack>
          ) : null}

          <FormLayout>
            <NumberInput
              label="Amount"
              units={isForeign ? currencySymbol(draft.currency) : currencySymbol(base)}
              value={draft.amount}
              onChange={v => set('amount', v)}
              placeholder="0"
              hasAutoFocus
              isRequired
              status={amountError ? {type: 'error', message: 'Enter an amount greater than 0'} : undefined}
            />
            {isForeign ? (
              <VStack gap={2}>
                <NumberInput
                  label={`Exchange rate (1 ${draft.currency} = ? ${base})`}
                  value={draft.rate}
                  onChange={v => set('rate', v)}
                  isRequired
                  status={rateError ? {type: 'error', message: 'Enter the exchange rate'} : undefined}
                />
                {baseAmount != null ? (
                  <Text type="supporting" color="secondary" hasTabularNumbers>
                    Recorded as {formatMoney(baseAmount)}
                  </Text>
                ) : null}
              </VStack>
            ) : null}

            {isTransfer ? (
              <HStack gap={3} vAlign="start">
                <Selector
                  label="From"
                  value={draft.accountId || undefined}
                  options={accountOptions}
                  onChange={v => set('accountId', v ?? '')}
                  placeholder="Choose…"
                  isRequired
                  status={accountError ? {type: 'error', message: 'Pick an account'} : undefined}
                  width="100%"
                />
                <Selector
                  label="To"
                  value={draft.toAccountId || undefined}
                  options={accountOptions.filter(o => o.value !== draft.accountId)}
                  onChange={v => set('toAccountId', v ?? '')}
                  placeholder="Choose…"
                  isRequired
                  status={toError ? {type: 'error', message: 'Pick a different account'} : undefined}
                  width="100%"
                />
              </HStack>
            ) : (
              <>
                <TextInput
                  label="Description"
                  value={draft.desc}
                  onChange={v => set('desc', v)}
                  onBlur={suggestCategory}
                  placeholder="What was this for?"
                  isOptional
                />
                <HStack gap={3} vAlign="start">
                  <Selector
                    label="Category"
                    value={draft.category || undefined}
                    options={categoryOptions}
                    onChange={v => set('category', v ?? '')}
                    placeholder="Choose…"
                    isRequired
                    status={categoryError ? {type: 'error', message: 'Pick a category'} : undefined}
                    width="100%"
                  />
                  <Selector
                    label="Account"
                    value={draft.accountId || undefined}
                    options={accountOptions}
                    onChange={v => set('accountId', v ?? '')}
                    placeholder="Choose…"
                    isRequired
                    status={accountError ? {type: 'error', message: 'Pick an account'} : undefined}
                    width="100%"
                  />
                </HStack>
              </>
            )}
            <HStack gap={3} vAlign="start">
              <DateInput
                label="Date"
                value={draft.date ? asISO(draft.date) : undefined}
                onChange={v => set('date', v ?? '')}
                isRequired
                status={dateError ? {type: 'error', message: 'Pick a date'} : undefined}
                width="100%"
              />
              <TimeInput
                label="Time"
                value={draft.time ? (draft.time as ISOTimeString) : undefined}
                onChange={v => set('time', v ? v.slice(0, 5) : '')}
                hasClear
                isOptional
                width="100%"
              />
            </HStack>
            {!isTransfer ? (
              <Selector
                label="Repeat"
                description="Recurring entries are added automatically when they fall due."
                value={draft.recurring}
                options={RECURRENCE}
                onChange={v => set('recurring', (v ?? 'none') as Recurrence)}
              />
            ) : null}
          </FormLayout>

          <Button
            label={showMore ? 'Fewer details' : 'More details: notes, tags, receipt, currency'}
            variant="ghost"
            size="sm"
            icon={<Icon icon={showMore ? ChevronUpIcon : ChevronDownIcon} />}
            onClick={() => setShowMore(s => !s)}
          />

          {showMore ? (
            <FormLayout>
              <TextArea label="Notes" value={draft.notes} onChange={v => set('notes', v)} rows={2} isOptional placeholder="Anything worth remembering" />
              <TextInput label="Tags" description="Separate with commas, e.g. trip, work" value={draft.tags} onChange={v => set('tags', v)} isOptional placeholder="trip, reimbursable" />
              {!isTransfer ? (
                <Selector
                  label="Currency"
                  description={`Totals are kept in ${base}. Pick another currency to enter a foreign amount with its rate.`}
                  value={draft.currency}
                  options={CURRENCIES.map(c => ({value: c.code, label: c.label}))}
                  onChange={onCurrency}
                />
              ) : null}
              {draft.receipt ? (
                <VStack gap={2}>
                  <Text weight="semibold">Receipt</Text>
                  <HStack>
                    <Thumbnail src={draft.receipt} alt="Receipt" label="Receipt" showRemoveOn="always" onRemove={() => set('receipt', undefined)} />
                  </HStack>
                </VStack>
              ) : (
                <FileInput label="Receipt photo" accept="image/*" value={null} onChange={attachPhoto} isLoading={photoBusy} isOptional placeholder="Choose a photo" />
              )}
            </FormLayout>
          ) : null}
        </VStack>
      </DialogFrame>
    </Dialog>
  );
}
