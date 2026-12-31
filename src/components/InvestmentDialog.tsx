import {useEffect, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {HStack} from '@astryxdesign/core/Layout';
import {Button} from '@astryxdesign/core/Button';
import {TextInput} from '@astryxdesign/core/TextInput';
import {TextArea} from '@astryxdesign/core/TextArea';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {DateInput} from '@astryxdesign/core/DateInput';
import {Selector} from '@astryxdesign/core/Selector';
import {useToast} from '@astryxdesign/core/Toast';
import {INVESTMENT_KINDS, asISO, type InvestmentKind} from '../lib/types';
import {todayISO} from '../lib/dates';
import {currencySymbol} from '../lib/format';
import {withValue} from '../lib/investments';
import {useStore} from '../state/store';

interface Props {
  isOpen: boolean;
  /** Investment to edit; undefined adds a new one */
  editId?: number;
  onClose: () => void;
}

const KIND_OPTIONS = INVESTMENT_KINDS.map(k => ({value: k.value, label: `${k.icon} ${k.label}`}));

export function InvestmentDialog({isOpen, editId, onClose}: Props) {
  const {investments, saveInvestment} = useStore();
  const showToast = useToast();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<InvestmentKind>('mutual_fund');
  const [invested, setInvested] = useState<number | null>(null);
  const [value, setValue] = useState<number | null>(null);
  const [units, setUnits] = useState<number | null>(null);
  const [start, setStart] = useState(todayISO());
  const [maturity, setMaturity] = useState('');
  const [notes, setNotes] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    const i = editId != null ? investments.find(x => x.id === editId) : undefined;
    setName(i?.name ?? '');
    setKind(i?.kind ?? 'mutual_fund');
    setInvested(i?.invested ?? null);
    setValue(i?.currentValue ?? null);
    setUnits(i?.units ?? null);
    setStart(i?.startDate ?? todayISO());
    setMaturity(i?.maturityDate ?? '');
    setNotes(i?.notes ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editId]);

  const nameError = touched && !name.trim();
  const investedError = touched && !(invested != null && invested >= 0);
  const valueError = touched && !(value != null && value >= 0);

  const submit = async () => {
    setTouched(true);
    if (!name.trim() || invested == null || invested < 0 || value == null || value < 0) return;
    setSaving(true);
    try {
      const today = todayISO();
      const existing = editId != null ? investments.find(x => x.id === editId) : undefined;
      const base = {
        ...(existing ?? {history: [] as {date: string; value: number}[]}),
        ...(editId != null ? {id: editId} : {}),
        name: name.trim(),
        kind,
        invested,
        units: units && units > 0 ? units : undefined,
        startDate: start || today,
        maturityDate: maturity || undefined,
        notes: notes.trim() || undefined,
        currentValue: existing?.currentValue ?? value,
        updatedAt: existing?.updatedAt ?? today,
      };
      // A changed value (or a brand new holding) goes into the history so the trend stays honest
      const next = !existing || existing.currentValue !== value ? withValue(base, value, today) : base;
      await saveInvestment(next);
      showToast({body: existing ? 'Investment updated' : 'Investment added', uniqueID: 'inv-saved'});
      onClose();
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not save the investment', type: 'error', uniqueID: 'inv-error'});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={480} purpose="form">
      <DialogFrame
        title={editId != null ? 'Edit investment' : 'Add investment'}
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            <Button label={editId != null ? 'Save changes' : 'Add investment'} variant="primary" isLoading={saving} onClick={submit} />
          </>
        }>
        <FormLayout>
          <TextInput
            label="Name"
            value={name}
            onChange={setName}
            placeholder="e.g. Nifty 50 index fund"
            hasAutoFocus
            isRequired
            status={nameError ? {type: 'error', message: 'Give it a name'} : undefined}
          />
          <Selector label="Type" value={kind} options={KIND_OPTIONS} onChange={v => setKind((v ?? 'other') as InvestmentKind)} />
          <HStack gap={3} vAlign="start">
            <NumberInput
              label="Amount invested"
              description="Everything you have put in"
              units={currencySymbol()}
              value={invested}
              onChange={setInvested}
              isRequired
              status={investedError ? {type: 'error', message: 'Enter the amount'} : undefined}
              width="100%"
            />
            <NumberInput
              label="Current value"
              description="What it is worth today"
              units={currencySymbol()}
              value={value}
              onChange={setValue}
              isRequired
              status={valueError ? {type: 'error', message: 'Enter the value'} : undefined}
              width="100%"
            />
          </HStack>
          <NumberInput label="Units" description="Shares, fund units or grams, if you track them" value={units} onChange={setUnits} isOptional />
          <HStack gap={3} vAlign="start">
            <DateInput label="Started on" value={start ? asISO(start) : undefined} onChange={v => setStart(v ?? '')} width="100%" />
            <DateInput label="Matures on" value={maturity ? asISO(maturity) : undefined} onChange={v => setMaturity(v ?? '')} isOptional width="100%" />
          </HStack>
          <TextArea label="Notes" value={notes} onChange={setNotes} rows={2} isOptional placeholder="Folio number, interest rate, anything worth remembering" />
        </FormLayout>
      </DialogFrame>
    </Dialog>
  );
}
