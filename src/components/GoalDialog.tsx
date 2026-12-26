import {useEffect, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {Button} from '@astryxdesign/core/Button';
import {TextInput} from '@astryxdesign/core/TextInput';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {DateInput} from '@astryxdesign/core/DateInput';
import {Selector} from '@astryxdesign/core/Selector';
import {useToast} from '@astryxdesign/core/Toast';
import {ICON_CHOICES, asISO} from '../lib/types';
import {todayISO} from '../lib/dates';
import {currencySymbol} from '../lib/format';
import {useStore} from '../state/store';

interface Props {
  isOpen: boolean;
  editId?: number;
  onClose: () => void;
}

export function GoalDialog({isOpen, editId, onClose}: Props) {
  const {goals, saveGoal} = useStore();
  const showToast = useToast();
  const [name, setName] = useState('');
  const [target, setTarget] = useState<number | null>(null);
  const [saved, setSaved] = useState<number | null>(0);
  const [date, setDate] = useState('');
  const [icon, setIcon] = useState('🎯');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    const g = editId != null ? goals.find(x => x.id === editId) : undefined;
    setName(g?.name ?? '');
    setTarget(g?.target ?? null);
    setSaved(g?.saved ?? 0);
    setDate(g?.targetDate ?? '');
    setIcon(g?.icon ?? '🎯');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editId]);

  const submit = async () => {
    setTouched(true);
    if (!name.trim() || !(target && target > 0)) return;
    setSaving(true);
    try {
      const existing = editId != null ? goals.find(x => x.id === editId) : undefined;
      await saveGoal({
        ...(existing ?? {contributions: [], createdAt: todayISO()}),
        ...(editId != null ? {id: editId} : {}),
        name: name.trim(),
        target: target,
        saved: Math.max(0, Number(saved) || 0),
        targetDate: date || undefined,
        icon,
        createdAt: existing?.createdAt ?? todayISO(),
        contributions: existing?.contributions ?? [],
      });
      showToast({body: editId != null ? 'Goal updated' : 'Goal created', uniqueID: 'goal-saved'});
      onClose();
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not save the goal', type: 'error', uniqueID: 'goal-error'});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={440} purpose="form">
      <DialogFrame
        title={editId != null ? 'Edit goal' : 'New savings goal'}
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            <Button label={editId != null ? 'Save changes' : 'Create goal'} variant="primary" isLoading={saving} onClick={submit} />
          </>
        }>
        <FormLayout>
          <TextInput label="Goal" value={name} onChange={setName} placeholder="e.g. Emergency fund" hasAutoFocus isRequired status={touched && !name.trim() ? {type: 'error', message: 'Name your goal'} : undefined} />
          <NumberInput label="Target amount" units={currencySymbol()} value={target} onChange={setTarget} isRequired status={touched && !(target && target > 0) ? {type: 'error', message: 'Enter a target above 0'} : undefined} />
          <NumberInput label="Already saved" units={currencySymbol()} value={saved} onChange={setSaved} isOptional />
          <DateInput label="Target date" value={date ? asISO(date) : undefined} onChange={v => setDate(v ?? '')} isOptional />
          <Selector label="Icon" value={icon} options={ICON_CHOICES.map(i => ({value: i, label: i}))} onChange={v => setIcon(v ?? '🎯')} />
        </FormLayout>
      </DialogFrame>
    </Dialog>
  );
}
