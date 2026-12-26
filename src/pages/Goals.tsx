import {useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {Dialog} from '@astryxdesign/core/Dialog';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {useImperativeAlertDialog} from '@astryxdesign/core/AlertDialog';
import {useToast} from '@astryxdesign/core/Toast';
import {FlagIcon, PlusIcon, TrophyIcon, BanknotesIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {KpiCard, formatCount} from '../components/KpiCard';
import {DialogFrame} from '../components/DialogFrame';
import {GoalDialog} from '../components/GoalDialog';
import {useStore} from '../state/store';
import type {Goal} from '../lib/types';
import {daysBetween, formatDate, parseLocalDate, todayISO} from '../lib/dates';
import {currencySymbol, formatMoney} from '../lib/format';

function plan(g: Goal): string {
  const left = g.target - g.saved;
  if (left <= 0) return 'Goal reached. Well done!';
  if (!g.targetDate) return `${formatMoney(left)} to go`;
  const today = parseLocalDate(todayISO());
  const days = daysBetween(today, parseLocalDate(g.targetDate));
  if (days < 0) return `${formatMoney(left)} to go · target date passed`;
  const months = Math.max(1, days / 30.4);
  return `${formatMoney(left)} to go · save about ${formatMoney(Math.ceil(left / months))}/month to finish by ${formatDate(g.targetDate)}`;
}

export function Goals() {
  const {goals, saveGoal, removeGoal} = useStore();
  const confirm = useImperativeAlertDialog();
  const showToast = useToast();
  const [dialog, setDialog] = useState<{open: boolean; id?: number}>({open: false});
  const [fund, setFund] = useState<{id: number; mode: 'add' | 'withdraw'} | null>(null);
  const [amount, setAmount] = useState<number | null>(null);

  const totalTarget = goals.reduce((s, g) => s + g.target, 0);
  const totalSaved = goals.reduce((s, g) => s + Math.min(g.saved, g.target), 0);
  const done = goals.filter(g => g.saved >= g.target).length;

  const applyFund = async () => {
    const g = goals.find(x => x.id === fund?.id);
    if (!g || !fund || !(amount && amount > 0)) return;
    const delta = fund.mode === 'add' ? amount : -Math.min(amount, g.saved);
    await saveGoal({...g, saved: g.saved + delta, contributions: [...g.contributions, {date: todayISO(), amount: delta}]});
    showToast({body: fund.mode === 'add' ? `Added ${formatMoney(amount)} to ${g.name}` : `Took ${formatMoney(-delta)} out of ${g.name}`, uniqueID: 'goal-fund'});
    setFund(null);
    setAmount(null);
  };

  const fundGoal = fund ? goals.find(g => g.id === fund.id) : undefined;

  return (
    <PageFrame
      title="Goals"
      subtitle="Save towards the things that matter."
      actions={<Button label="New goal" variant="primary" icon={<Icon icon={PlusIcon} />} onClick={() => setDialog({open: true})} />}>
      {goals.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Icon icon={FlagIcon} size="lg" />}
            title="No goals yet"
            description="Set a target for a trip, an emergency fund or a new laptop, then add money as you save."
            actions={<Button label="New goal" variant="primary" onClick={() => setDialog({open: true})} />}
          />
        </Card>
      ) : (
        <>
          <Grid columns={{minWidth: 160, max: 3, repeat: 'fit'}} gap={4}>
            <KpiCard label="Saved so far" amount={totalSaved} format={formatMoney} icon={BanknotesIcon} tone="success" hint={`of ${formatMoney(totalTarget)} in targets`} />
            <KpiCard label="Active goals" amount={goals.length - done} format={formatCount} icon={FlagIcon} />
            <KpiCard label="Reached" amount={done} format={formatCount} icon={TrophyIcon} tone={done ? 'success' : 'default'} />
          </Grid>
          <Grid columns={{minWidth: 320, max: 3, repeat: 'fit'}} gap={4}>
            {goals.map(g => {
              const pct = g.target > 0 ? Math.min(100, (g.saved / g.target) * 100) : 0;
              const reached = g.saved >= g.target;
              return (
                <Card key={g.id}>
                  <VStack gap={3}>
                    <HStack hAlign="between" vAlign="center">
                      <HStack gap={2} vAlign="center">
                        <Text type="large">{g.icon}</Text>
                        <Heading level={3} accessibilityLevel={2}>
                          {g.name}
                        </Heading>
                      </HStack>
                      <MoreMenu
                        size="sm"
                        label={`Actions for ${g.name}`}
                        items={[
                          {label: 'Edit', onClick: () => setDialog({open: true, id: g.id})},
                          {
                            label: 'Delete',
                            variant: 'destructive',
                            onClick: () =>
                              confirm.show({
                                title: `Delete "${g.name}"?`,
                                description: 'The goal and its history are removed. Your transactions are not affected.',
                                actionLabel: 'Delete',
                                onAction: async () => {
                                  confirm.hide();
                                  await removeGoal(g.id!);
                                  showToast({body: 'Goal deleted', uniqueID: 'goal-deleted'});
                                },
                              }),
                          },
                        ]}
                      />
                    </HStack>
                    <ProgressBar label={`${g.name} progress`} isLabelHidden value={pct} variant={reached ? 'success' : 'neutral'} />
                    <HStack hAlign="between" vAlign="center">
                      <Text type="large" weight="semibold" hasTabularNumbers>
                        {formatMoney(g.saved)}
                      </Text>
                      <HStack gap={2} vAlign="center">
                        <Text type="supporting" color="secondary" hasTabularNumbers>
                          of {formatMoney(g.target)}
                        </Text>
                        {reached ? <Badge label="Reached" variant="success" /> : <Badge label={`${Math.round(pct)}%`} variant="neutral" />}
                      </HStack>
                    </HStack>
                    <Text type="supporting" color="secondary">
                      {plan(g)}
                    </Text>
                    <HStack gap={2}>
                      <Button label="Add money" variant="secondary" size="sm" onClick={() => setFund({id: g.id!, mode: 'add'})} />
                      <Button label="Withdraw" variant="ghost" size="sm" isDisabled={g.saved <= 0} onClick={() => setFund({id: g.id!, mode: 'withdraw'})} />
                    </HStack>
                  </VStack>
                </Card>
              );
            })}
          </Grid>
        </>
      )}

      <GoalDialog isOpen={dialog.open} editId={dialog.id} onClose={() => setDialog({open: false})} />
      <Dialog isOpen={fund != null} onOpenChange={open => !open && setFund(null)} width={400} purpose="form">
        <DialogFrame
          title={fundGoal ? `${fundGoal.icon} ${fundGoal.name}` : 'Goal'}
          onClose={() => setFund(null)}
          footer={
            <>
              <Button label="Cancel" variant="ghost" onClick={() => setFund(null)} />
              <Button label={fund?.mode === 'withdraw' ? 'Withdraw' : 'Add money'} variant="primary" isDisabled={!(amount && amount > 0)} onClick={applyFund} />
            </>
          }>
          <VStack gap={4}>
            <SegmentedControl label="Direction" layout="fill" value={fund?.mode ?? 'add'} onChange={v => fund && setFund({...fund, mode: v as 'add' | 'withdraw'})}>
              <SegmentedControlItem value="add" label="Add" />
              <SegmentedControlItem value="withdraw" label="Withdraw" />
            </SegmentedControl>
            <FormLayout>
              <NumberInput label="Amount" units={currencySymbol()} value={amount} onChange={setAmount} hasAutoFocus />
            </FormLayout>
          </VStack>
        </DialogFrame>
      </Dialog>
      {confirm.element}
    </PageFrame>
  );
}
