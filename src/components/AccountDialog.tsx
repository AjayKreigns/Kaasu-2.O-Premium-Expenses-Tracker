import {useEffect, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {Button} from '@astryxdesign/core/Button';
import {TextInput} from '@astryxdesign/core/TextInput';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {useToast} from '@astryxdesign/core/Toast';
import type {AccountKind} from '../lib/types';
import {ACCOUNT_KINDS} from '../lib/types';
import {currencySymbol} from '../lib/format';
import {useStore} from '../state/store';

interface Props {
  isOpen: boolean;
  /** Account to edit; undefined creates a new one */
  editId?: number;
  onClose: () => void;
}

export function AccountDialog({isOpen, editId, onClose}: Props) {
  const {accounts, saveAccount} = useStore();
  const showToast = useToast();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('bank');
  const [opening, setOpening] = useState<number | null>(0);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    const a = editId != null ? accounts.find(x => x.id === editId) : undefined;
    setName(a?.name ?? '');
    setKind(a?.kind ?? 'bank');
    setOpening(a?.openingBalance ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editId]);

  const duplicate = accounts.some(a => a.id !== editId && a.name.trim().toLowerCase() === name.trim().toLowerCase());
  const nameError = touched && (!name.trim() ? 'Give the account a name' : duplicate ? 'You already have an account with this name' : undefined);
  const owed = kind === 'credit_card' || kind === 'loan';

  const submit = async () => {
    setTouched(true);
    if (!name.trim() || duplicate) return;
    setSaving(true);
    try {
      const existing = editId != null ? accounts.find(x => x.id === editId) : undefined;
      await saveAccount({...(existing ?? {}), ...(editId != null ? {id: editId} : {}), name: name.trim(), kind, openingBalance: Number(opening) || 0});
      showToast({body: editId != null ? 'Account updated' : 'Account added', uniqueID: 'account-saved'});
      onClose();
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not save the account', type: 'error', uniqueID: 'account-error'});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={440} purpose="form">
      <DialogFrame
        title={editId != null ? 'Edit account' : 'Add account'}
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            <Button label={editId != null ? 'Save changes' : 'Add account'} variant="primary" isLoading={saving} onClick={submit} />
          </>
        }>
        <FormLayout>
          <TextInput label="Name" value={name} onChange={setName} placeholder="e.g. HDFC Savings" hasAutoFocus isRequired status={nameError ? {type: 'error', message: nameError} : undefined} />
          <Selector label="Type" value={kind} options={ACCOUNT_KINDS} onChange={v => setKind((v ?? 'bank') as AccountKind)} />
          <NumberInput
            label="Opening balance"
            description={owed ? 'Enter what you owe as a negative number, e.g. -15000.' : 'What the account held before your first transaction here.'}
            units={currencySymbol()}
            value={opening}
            onChange={setOpening}
          />
        </FormLayout>
      </DialogFrame>
    </Dialog>
  );
}
