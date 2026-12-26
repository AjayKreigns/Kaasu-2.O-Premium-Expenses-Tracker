import {useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {List, ListItem} from '@astryxdesign/core/List';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {useImperativeAlertDialog} from '@astryxdesign/core/AlertDialog';
import {useToast} from '@astryxdesign/core/Toast';
import {BellAlertIcon, CalendarDaysIcon, CheckCircleIcon, ExclamationTriangleIcon, PlusIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {KpiCard, formatCount} from '../components/KpiCard';
import {BillDialog} from '../components/BillDialog';
import {useStore, requestReminderPermission} from '../state/store';
import {billStatus, dueLabel} from '../lib/bills';
import {formatDate, todayISO} from '../lib/dates';
import {formatMoney} from '../lib/format';
import type {Bill} from '../lib/types';

const REPEAT_LABEL = {none: 'One-time', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly'} as const;

export function Bills() {
  const {bills, payBill, removeBill} = useStore();
  const confirm = useImperativeAlertDialog();
  const showToast = useToast();
  const [dialog, setDialog] = useState<{open: boolean; id?: number}>({open: false});

  const rows = useMemo(
    () => bills.map(b => ({b, ...billStatus(b)})).sort((a, c) => Number(a.b.isPaid) - Number(c.b.isPaid) || a.days - c.days),
    [bills],
  );
  const open = rows.filter(r => r.status !== 'paid');
  const overdue = open.filter(r => r.status === 'overdue');
  const month = todayISO().slice(0, 7);
  const dueThisMonth = open.filter(r => r.b.due.slice(0, 7) <= month).reduce((s, r) => s + r.b.amount, 0);

  const pay = async (b: Bill) => {
    await payBill(b);
    requestReminderPermission();
    showToast({body: `${b.name} marked as paid and added to your expenses`, uniqueID: 'bill-paid'});
  };

  return (
    <PageFrame
      title="Bills"
      subtitle="Never miss a due date."
      actions={<Button label="Add bill" variant="primary" icon={<Icon icon={PlusIcon} />} onClick={() => setDialog({open: true})} />}>
      {bills.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Icon icon={BellAlertIcon} size="lg" />}
            title="No bills yet"
            description="Add rent, electricity, subscriptions or EMIs. Kaasu reminds you before they are due and logs the expense when you mark them paid."
            actions={<Button label="Add bill" variant="primary" onClick={() => setDialog({open: true})} />}
          />
        </Card>
      ) : (
        <>
          <Grid columns={{minWidth: 160, max: 3, repeat: 'fit'}} gap={4}>
            <KpiCard label="Due this month" amount={dueThisMonth} format={formatMoney} icon={CalendarDaysIcon} hint={`${open.length} unpaid bill${open.length === 1 ? '' : 's'}`} />
            <KpiCard label="Overdue" amount={overdue.length} format={formatCount} icon={ExclamationTriangleIcon} tone={overdue.length ? 'error' : 'default'} hint={overdue.length ? formatMoney(overdue.reduce((s, r) => s + r.b.amount, 0)) : 'All caught up'} />
            <KpiCard label="Paid" amount={rows.length - open.length} format={formatCount} icon={CheckCircleIcon} tone="success" hint="One-time bills you've settled" />
          </Grid>
          <Card>
            <VStack gap={3}>
              <Heading level={3} accessibilityLevel={2}>
                All bills
              </Heading>
              <List hasDividers>
                {rows.map(({b, status, days}) => (
                  <ListItem
                    key={b.id}
                    label={
                      <HStack gap={2} vAlign="center">
                        <Text weight="semibold">{b.name}</Text>
                        <Badge
                          label={status === 'paid' ? 'Paid' : dueLabel(days)}
                          variant={status === 'overdue' ? 'error' : status === 'today' || status === 'soon' ? 'warning' : status === 'paid' ? 'success' : 'neutral'}
                        />
                      </HStack>
                    }
                    description={`${b.category} · ${REPEAT_LABEL[b.repeat]} · ${status === 'paid' && b.lastPaid ? `paid ${formatDate(b.lastPaid)}` : `due ${formatDate(b.due)}`}`}
                    endContent={
                      <HStack gap={2} vAlign="center">
                        <Text weight="semibold" hasTabularNumbers>
                          {formatMoney(b.amount)}
                        </Text>
                        {status !== 'paid' ? <Button label="Mark paid" variant="secondary" size="sm" onClick={() => pay(b)} /> : null}
                        <MoreMenu
                          size="sm"
                          label={`Actions for ${b.name}`}
                          items={[
                            {label: 'Edit', onClick: () => setDialog({open: true, id: b.id})},
                            {
                              label: 'Delete',
                              variant: 'destructive',
                              onClick: () =>
                                confirm.show({
                                  title: `Delete "${b.name}"?`,
                                  description: 'Past payments stay in your transactions.',
                                  actionLabel: 'Delete',
                                  onAction: async () => {
                                    confirm.hide();
                                    await removeBill(b.id!);
                                    showToast({body: 'Bill deleted', uniqueID: 'bill-deleted'});
                                  },
                                }),
                            },
                          ]}
                        />
                      </HStack>
                    }
                  />
                ))}
              </List>
            </VStack>
          </Card>
        </>
      )}
      <BillDialog isOpen={dialog.open} editId={dialog.id} onClose={() => setDialog({open: false})} />
      {confirm.element}
    </PageFrame>
  );
}
