import {useEffect, useState} from 'react';
import {Dialog} from '@astryxdesign/core/Dialog';
import {DialogFrame} from './DialogFrame';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {VStack} from '@astryxdesign/core/Layout';
import {Button} from '@astryxdesign/core/Button';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Selector} from '@astryxdesign/core/Selector';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {useToast} from '@astryxdesign/core/Toast';
import type {FlowType} from '../lib/types';
import {COLOR_CHOICES, ICON_CHOICES, categoryKey} from '../lib/types';
import {useStore} from '../state/store';

interface Props {
  isOpen: boolean;
  /** Existing category to edit; undefined adds a new one */
  edit?: {kind: FlowType; name: string};
  defaultKind: FlowType;
  onClose: () => void;
}

export function CategoryDialog({isOpen, edit, defaultKind, onClose}: Props) {
  const {categories, addCategory, editCategory} = useStore();
  const showToast = useToast();
  const [kind, setKind] = useState<FlowType>(defaultKind);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('📦');
  const [color, setColor] = useState(0);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTouched(false);
    const c = edit ? categories.find(x => x.key === categoryKey(edit.kind, edit.name)) : undefined;
    setKind(c?.kind ?? defaultKind);
    setName(c?.name ?? '');
    setIcon(c?.icon ?? '📦');
    setColor(c?.color ?? categories.filter(x => x.kind === defaultKind).length % 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, edit?.name, edit?.kind]);

  const trimmed = name.trim();
  const clash = categories.some(c => c.kind === kind && c.name.toLowerCase() === trimmed.toLowerCase() && !(edit && c.name === edit.name && c.kind === edit.kind));
  const error = touched ? (!trimmed ? 'Give the category a name' : clash ? 'This category already exists' : undefined) : undefined;
  const isOther = edit?.name === 'Other';

  const submit = async () => {
    setTouched(true);
    if (!trimmed || clash) return;
    setSaving(true);
    try {
      if (edit) await editCategory(edit.kind, edit.name, {name: trimmed, icon, color});
      else await addCategory({key: categoryKey(kind, trimmed), name: trimmed, kind, icon, color});
      showToast({body: edit ? 'Category updated' : 'Category added', uniqueID: 'category-saved'});
      onClose();
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not save the category', type: 'error', uniqueID: 'category-error'});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={open => !open && onClose()} width={420} purpose="form">
      <DialogFrame
        title={edit ? 'Edit category' : 'New category'}
        subtitle={edit ? 'Renaming also updates the transactions, budget and bills that use it.' : undefined}
        onClose={onClose}
        footer={
          <>
            <Button label="Cancel" variant="ghost" onClick={onClose} />
            <Button label={edit ? 'Save changes' : 'Add category'} variant="primary" isLoading={saving} onClick={submit} />
          </>
        }>
        <VStack gap={4}>
          {!edit ? (
            <SegmentedControl label="Category type" layout="fill" value={kind} onChange={v => setKind(v as FlowType)}>
              <SegmentedControlItem value="expense" label="Expense" />
              <SegmentedControlItem value="income" label="Income" />
            </SegmentedControl>
          ) : null}
          <FormLayout>
            <TextInput label="Name" value={name} onChange={setName} hasAutoFocus isRequired isDisabled={isOther} disabledMessage={isOther ? '"Other" is the fallback category and keeps its name' : undefined} status={error ? {type: 'error', message: error} : undefined} />
            <Selector label="Icon" value={icon} options={ICON_CHOICES.map(i => ({value: i, label: i}))} onChange={v => setIcon(v ?? '📦')} />
            <Selector label="Colour" value={String(color)} options={COLOR_CHOICES.map(c => ({value: String(c.value), label: c.label}))} onChange={v => setColor(Number(v ?? 0))} />
          </FormLayout>
        </VStack>
      </DialogFrame>
    </Dialog>
  );
}
