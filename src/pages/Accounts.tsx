import {useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {useImperativeAlertDialog} from '@astryxdesign/core/AlertDialog';
import {useToast} from '@astryxdesign/core/Toast';
import {
  ArchiveBoxIcon,
  ArrowsRightLeftIcon,
  BanknotesIcon,
  BuildingLibraryIcon,
  ChartBarIcon,
  CreditCardIcon,
  PencilSquareIcon,
  PlusIcon,
  ReceiptPercentIcon,
  ScaleIcon,
  WalletIcon,
} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {KpiCard} from '../components/KpiCard';
import {AccountDialog} from '../components/AccountDialog';
import {NetWorthChart} from '../charts/Charts';
import {useStore} from '../state/store';
import {useUI} from '../state/ui';
import {ACCOUNT_KINDS, type AccountKind} from '../lib/types';
import {formatSigned} from '../lib/format';
import {netWorthSeries} from '../lib/stats';

const KIND_ICON: Record<AccountKind, typeof BanknotesIcon> = {
  cash: BanknotesIcon,
  bank: BuildingLibraryIcon,
  savings: ArchiveBoxIcon,
  credit_card: CreditCardIcon,
  investment: ChartBarIcon,
  loan: ReceiptPercentIcon,
};

export function Accounts() {
  const {accounts, transactions, balances, saveAccount, removeAccount} = useStore();
  const {openTransaction} = useUI();
  const confirm = useImperativeAlertDialog();
  const showToast = useToast();
  const [dialog, setDialog] = useState<{open: boolean; id?: number}>({open: false});

  const active = accounts.filter(a => !a.isArchived);
  const archived = accounts.filter(a => a.isArchived);
  const total = active.reduce((s, a) => s + (balances.get(a.id!) ?? 0), 0);
  const assets = active.reduce((s, a) => s + Math.max(0, balances.get(a.id!) ?? 0), 0);
  const owed = active.reduce((s, a) => s + Math.max(0, -(balances.get(a.id!) ?? 0)), 0);
  const series = useMemo(() => netWorthSeries(active, transactions, 12), [active, transactions]);

  const hasTx = (id: number) => transactions.some(t => t.accountId === id || t.toAccountId === id);

  const askDelete = (id: number, name: string) =>
    confirm.show({
      title: `Delete "${name}"?`,
      description: 'The account has no transactions, so nothing else changes.',
      actionLabel: 'Delete',
      onAction: async () => {
        confirm.hide();
        try {
          await removeAccount(id);
          showToast({body: 'Account deleted', uniqueID: 'account-deleted'});
        } catch (e) {
          showToast({body: e instanceof Error ? e.message : 'Could not delete', type: 'error', uniqueID: 'account-del-error'});
        }
      },
    });

  const card = (id: number) => {
    const a = accounts.find(x => x.id === id)!;
    const bal = balances.get(id) ?? 0;
    const kindLabel = ACCOUNT_KINDS.find(k => k.value === a.kind)?.label ?? a.kind;
    const items = [
      {label: 'Edit', onClick: () => setDialog({open: true, id})},
      {
        label: a.isArchived ? 'Restore' : 'Archive',
        onClick: async () => {
          if (!a.isArchived && active.length <= 1) {
            showToast({body: 'Keep at least one active account', type: 'error', uniqueID: 'account-last'});
            return;
          }
          await saveAccount({...a, isArchived: !a.isArchived});
        },
      },
      ...(!hasTx(id) ? [{label: 'Delete', onClick: () => askDelete(id, a.name)}] : []),
    ];
    return (
      <Card key={id}>
        <VStack gap={3}>
          <HStack hAlign="between" vAlign="center">
            <HStack gap={2} vAlign="center">
              <Icon icon={KIND_ICON[a.kind]} color="secondary" />
              <Heading level={3} accessibilityLevel={2}>
                {a.name}
              </Heading>
            </HStack>
            <MoreMenu size="sm" label={`Actions for ${a.name}`} items={items} />
          </HStack>
          <Text type="large" size="2xl" weight="bold" hasTabularNumbers textWrap="nowrap">
            {formatSigned(bal)}
          </Text>
          <HStack gap={2} vAlign="center" hAlign="between">
            <Badge label={a.isArchived ? `${kindLabel} · archived` : kindLabel} variant="neutral" />
            {!a.isArchived ? (
              <IconButton label={`Edit ${a.name}`} tooltip="Edit" variant="ghost" size="sm" icon={<Icon icon={PencilSquareIcon} />} onClick={() => setDialog({open: true, id})} />
            ) : null}
          </HStack>
        </VStack>
      </Card>
    );
  };

  return (
    <PageFrame
      title="Accounts"
      subtitle="Cash, banks, cards and loans in one net worth."
      actions={
        <HStack gap={2}>
          <Button label="Transfer" variant="secondary" icon={<Icon icon={ArrowsRightLeftIcon} />} onClick={() => openTransaction(undefined, {type: 'transfer'})} isDisabled={active.length < 2} />
          <Button label="Add account" variant="primary" icon={<Icon icon={PlusIcon} />} onClick={() => setDialog({open: true})} />
        </HStack>
      }>
      <Grid columns={{minWidth: 160, max: 3, repeat: 'fit'}} gap={4}>
        <KpiCard label="Net worth" amount={total} format={formatSigned} icon={ScaleIcon} tone={total < 0 ? 'error' : 'default'} hint={`${active.length} active account${active.length === 1 ? '' : 's'}`} />
        <KpiCard label="Assets" amount={assets} format={formatSigned} icon={WalletIcon} tone="success" />
        <KpiCard label="Owed" amount={owed} format={formatSigned} icon={CreditCardIcon} tone={owed > 0 ? 'error' : 'default'} hint="Cards and loans with a negative balance" />
      </Grid>

      <Card>
        <VStack gap={4}>
          <VStack gap={0.5}>
            <Heading level={3} accessibilityLevel={2}>
              Net worth over time
            </Heading>
            <Text type="supporting" color="secondary">
              Month-end total of your active accounts
            </Text>
          </VStack>
          {transactions.length === 0 ? <EmptyState title="Nothing to chart yet" description="Add transactions to see your balance grow." isCompact /> : <NetWorthChart data={series} />}
        </VStack>
      </Card>

      <Grid columns={{minWidth: 260, max: 3, repeat: 'fit'}} gap={4}>
        {active.map(a => card(a.id!))}
      </Grid>

      {archived.length ? (
        <VStack gap={3}>
          <Heading level={3} accessibilityLevel={2}>
            Archived
          </Heading>
          <Grid columns={{minWidth: 260, max: 3, repeat: 'fit'}} gap={4}>
            {archived.map(a => card(a.id!))}
          </Grid>
        </VStack>
      ) : null}

      <AccountDialog isOpen={dialog.open} editId={dialog.id} onClose={() => setDialog({open: false})} />
      {confirm.element}
    </PageFrame>
  );
}
