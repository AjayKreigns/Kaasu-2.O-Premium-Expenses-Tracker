import {useEffect, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {VStack} from '@astryxdesign/core/Layout';
import {Button} from '@astryxdesign/core/Button';
import {Text} from '@astryxdesign/core/Text';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {useToast} from '@astryxdesign/core/Toast';
import type {Budgets} from '../lib/types';
import {currencySymbol} from '../lib/format';
import {useStore} from '../state/store';

export function BudgetDialog({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const {budgets, setBudgets, categories} = useStore();
  const expenseCats = categories.filter(c => c.kind === 'expense');
  const showToast = useToast();
  const [draft, setDraft] = useState<Budgets>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) setDraft({...budgets});
  }, [isOpen, budgets]);

  const submit = async () => {
    setSaving(true);
    try {
      const clean: Budgets = {};
      expenseCats.forEach(c => (clean[c.name] = Math.max(0, Number(draft[c.name]) || 0)));
      await setBudgets(clean);
      showToast({body: 'Budgets saved', uniqueID: 'budget-saved'});
      onClose();
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not save budgets', type: 'error', uniqueID: 'budget-error'});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={440} purpose="form">
      <DialogFrame
        title="Monthly budgets"
        subtitle="Set a spending limit per category. Use 0 for no limit."
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            <Button label="Save budgets" variant="primary" isLoading={saving} onClick={submit} />
          </>
        }>
        <VStack gap={5}>
        <FormLayout>
          {expenseCats.map(c => (
            <NumberInput
              key={c.key}
              label={`${c.icon} ${c.name}`}
              units={currencySymbol()}
              min={0}
              value={draft[c.name] ?? 0}
              onChange={v => setDraft(d => ({...d, [c.name]: v}))}
            />
          ))}
        </FormLayout>
        <Text type="supporting" color="secondary">
          Limits reset on the 1st of every month.
        </Text>
      </VStack>
      </DialogFrame>
    </Dialog>
  );
}
