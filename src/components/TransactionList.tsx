import {useMemo, useState, type Dispatch, type ReactNode, type SetStateAction} from 'react';
import {
  Table,
  TableSelectionToolbar,
  pixel,
  proportional,
  useTableSelection,
  useTableSelectionState,
} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {List, ListItem} from '@astryxdesign/core/List';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {Badge} from '@astryxdesign/core/Badge';
import {Icon} from '@astryxdesign/core/Icon';
import {IconButton} from '@astryxdesign/core/IconButton';
import {RowMenu} from './RowMenu';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {ArrowPathIcon, BanknotesIcon, PaperClipIcon, PencilSquareIcon, TrashIcon} from '@heroicons/react/24/outline';
import type {Transaction} from '../lib/types';
import {categoryKey} from '../lib/types';
import {formatDate, formatDateTime, formatTime} from '../lib/dates';
import {formatMoney, formatMoneyIn} from '../lib/format';
import {useStore} from '../state/store';

interface Row extends Record<string, unknown>, Transaction {
  rowId: string;
}

export interface Selection {
  selectedKeys: Set<string>;
  setSelectedKeys: Dispatch<SetStateAction<Set<string>>>;
}

interface Props {
  rows: Transaction[];
  onEdit?: (id: number) => void;
  onDelete?: (id: number) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  /** Hide the Type column (e.g. on the dashboard where the signed amount says it all) */
  hideType?: boolean;
  /** Turns on row checkboxes; the page owns the selected keys */
  selection?: Selection;
  /** Buttons for the bar that appears while rows are selected */
  bulkActions?: (ids: number[]) => ReactNode;
}

function Amount({t}: {t: Transaction}) {
  if (t.type === 'transfer') return <Badge label={formatMoney(t.amount)} variant="neutral" />;
  const isInc = t.type === 'income';
  return <Badge label={`${isInc ? '+' : '-'}${formatMoney(t.amount)}`} variant={isInc ? 'success' : 'error'} />;
}

export function TransactionList({rows, onEdit, onDelete, emptyTitle = 'No transactions found', emptyDescription, hideType, selection, bulkActions}: Props) {
  const {accounts, categories} = useStore();
  const isPhone = useMediaQuery('(max-width: 720px)');
  const hasActions = !!(onEdit || onDelete);
  const data: Row[] = useMemo(() => rows.map(t => ({...t, rowId: String(t.id)})), [rows]);

  const accountName = useMemo(() => new Map(accounts.map(a => [a.id, a.name])), [accounts]);
  const icons = useMemo(() => new Map(categories.map(c => [c.key, c.icon])), [categories]);
  const showAccount = accounts.length > 1;

  const title = (t: Transaction) => (t.type === 'transfer' ? t.desc : t.desc);
  const subtitle = (t: Transaction) => {
    if (t.type === 'transfer') return `Transfer · ${accountName.get(t.accountId) ?? '?'} → ${accountName.get(t.toAccountId) ?? '?'}`;
    const icon = icons.get(categoryKey(t.type, t.category));
    const parts = [`${icon ? icon + ' ' : ''}${t.category}`];
    if (showAccount && t.accountId != null) parts.push(accountName.get(t.accountId) ?? '');
    if (t.currency && t.origAmount != null) parts.push(formatMoneyIn(t.origAmount, t.currency));
    if (t.tags?.length) parts.push(t.tags.map(x => `#${x}`).join(' '));
    return parts.filter(Boolean).join(' · ');
  };

  // Selection (hooks always run; the plugin is only attached when the page asked for it)
  const [ownKeys, setOwnKeys] = useState<Set<string>>(new Set());
  const keys = selection?.selectedKeys ?? ownKeys;
  const setKeys = selection?.setSelectedKeys ?? setOwnKeys;
  const {selectionConfig, selectionState} = useTableSelectionState({data, idKey: 'rowId', selectedKeys: keys, setSelectedKeys: setKeys});
  const selectionPlugin = useTableSelection({...selectionConfig, getRowLabel: (t: Row) => t.desc});

  const empty = <EmptyState icon={<Icon icon={BanknotesIcon} size="lg" />} title={emptyTitle} description={emptyDescription} isCompact />;
  if (rows.length === 0) return empty;

  if (isPhone) {
    return (
      <List hasDividers>
        {rows.map(t => (
          <ListItem
            key={t.id}
            label={title(t)}
            description={`${formatDateTime(t.date, t.time)} · ${subtitle(t)}`}
            endContent={
              <HStack gap={1} vAlign="center">
                <Amount t={t} />
                {hasActions && t.id != null ? (
                  <RowMenu
                    size="sm"
                    label={`Actions for ${t.desc}`}
                    items={[
                      ...(onEdit ? [{label: 'Edit', onClick: () => onEdit(t.id!)}] : []),
                      ...(onDelete ? [{label: 'Delete', onClick: () => onDelete(t.id!)}] : []),
                    ]}
                  />
                ) : null}
              </HStack>
            }
          />
        ))}
      </List>
    );
  }

  const columns: TableColumn<Row>[] = [
    {
      key: 'desc',
      header: 'Transaction',
      width: proportional(2, {minWidth: 220}),
      renderCell: t => (
        <VStack gap={0.5}>
          <HStack gap={1.5} vAlign="center">
            <Text weight="semibold" maxLines={1}>
              {title(t)}
            </Text>
            {t.recurring && t.recurring !== 'none' ? <Icon icon={ArrowPathIcon} size="xsm" color="secondary" /> : null}
            {t.receipt ? <Icon icon={PaperClipIcon} size="xsm" color="secondary" /> : null}
          </HStack>
          <Text type="supporting" color="secondary" maxLines={1}>
            {subtitle(t)}
          </Text>
        </VStack>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      width: pixel(120),
      renderCell: t => (
        <VStack gap={0.5}>
          <Text color="secondary" hasTabularNumbers>
            {formatDate(t.date)}
          </Text>
          {t.time ? (
            <Text type="supporting" color="secondary" hasTabularNumbers>
              {formatTime(t.time)}
            </Text>
          ) : null}
        </VStack>
      ),
    },
    ...(hideType
      ? []
      : [
          {
            key: 'type',
            header: 'Type',
            width: pixel(110),
            renderCell: (t: Row) => <Badge label={t.type === 'income' ? 'Income' : t.type === 'transfer' ? 'Transfer' : 'Expense'} variant={t.type === 'income' ? 'success' : 'neutral'} />,
          },
        ]),
    {key: 'amount', header: 'Amount', width: pixel(140), align: 'end', renderCell: t => <Amount t={t} />},
    ...(hasActions
      ? [
          {
            key: 'actions',
            header: '',
            width: pixel(96),
            align: 'end' as const,
            renderCell: (t: Row) => (
              <HStack gap={0.5}>
                {onEdit ? <IconButton label={`Edit ${t.desc}`} tooltip="Edit" variant="ghost" size="sm" icon={<Icon icon={PencilSquareIcon} />} onClick={() => onEdit(t.id!)} /> : null}
                {onDelete ? <IconButton label={`Delete ${t.desc}`} tooltip="Delete" variant="ghost" size="sm" icon={<Icon icon={TrashIcon} />} onClick={() => onDelete(t.id!)} /> : null}
              </HStack>
            ),
          },
        ]
      : []),
  ];

  return (
    <VStack gap={3}>
      {selection && bulkActions && selectionState.hasSelection ? (
        <TableSelectionToolbar selection={selectionState} startContent={bulkActions([...selectionState.selectedKeys].map(Number))} />
      ) : null}
      <Table<Row>
        data={data}
        columns={columns}
        idKey="rowId"
        hasHover
        dividers="rows"
        emptyState={empty}
        plugins={selection ? {selection: selectionPlugin} : undefined}
      />
    </VStack>
  );
}
