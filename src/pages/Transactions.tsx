import {useMemo, useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack, StackItem} from '@astryxdesign/core/Layout';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {TextInput} from '@astryxdesign/core/TextInput';
import {Selector} from '@astryxdesign/core/Selector';
import {Pagination} from '@astryxdesign/core/Pagination';
import {Text} from '@astryxdesign/core/Text';
import {DropdownMenu} from '@astryxdesign/core/DropdownMenu';
import {useImperativeAlertDialog} from '@astryxdesign/core/AlertDialog';
import {useToast} from '@astryxdesign/core/Toast';
import {ArrowDownTrayIcon, ArrowUpTrayIcon, DocumentArrowDownIcon, DocumentTextIcon, EllipsisHorizontalIcon, PlusIcon, TrashIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {RangeFilter} from '../components/RangeFilter';
import {TransactionList} from '../components/TransactionList';
import {useStore} from '../state/store';
import {useUI} from '../state/ui';
import type {DateRange, Transaction, TxType} from '../lib/types';
import {filterByRange, rangeLabel} from '../lib/dates';
import {exportCSV} from '../lib/csv';
import {downloadPDF} from '../lib/pdf';
import {formatMoney} from '../lib/format';
import {calculateTotals} from '../lib/stats';

const TYPE_OPTIONS = [
  {value: 'All', label: 'All types'},
  {value: 'income', label: 'Income'},
  {value: 'expense', label: 'Expense'},
  {value: 'transfer', label: 'Transfer'},
];

export function Transactions() {
  const {transactions, accounts, categories, remove, removeMany, restore, updateMany, clearAll} = useStore();
  const {openTransaction, openImport, openStatementImport} = useUI();
  const confirm = useImperativeAlertDialog();
  const showToast = useToast();

  const [range, setRange] = useState<DateRange>({key: 'all'});
  const [type, setType] = useState<'All' | TxType>('All');
  const [category, setCategory] = useState('All');
  const [account, setAccount] = useState('All');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const categoryOptions = useMemo(() => {
    const pool = categories.filter(c => type === 'All' || type === 'transfer' || c.kind === type);
    const names = [...new Set(pool.map(c => c.name))];
    return [{value: 'All', label: 'All categories'}, ...names.map(c => ({value: c, label: c}))];
  }, [type, categories]);
  const accountOptions = useMemo(() => [{value: 'All', label: 'All accounts'}, ...accounts.map(a => ({value: String(a.id), label: a.name}))], [accounts]);

  // One source of truth for the table AND the PDF export
  const filtered = useMemo(() => {
    let rows = filterByRange(transactions, range);
    if (type !== 'All') rows = rows.filter(e => e.type === type);
    if (category !== 'All') rows = rows.filter(e => e.category === category);
    if (account !== 'All') rows = rows.filter(e => String(e.accountId) === account || String(e.toAccountId) === account);
    const term = search.trim().toLowerCase().replace(/^#/, '');
    if (term) {
      rows = rows.filter(
        e =>
          e.desc.toLowerCase().includes(term) ||
          e.category.toLowerCase().includes(term) ||
          (e.notes ?? '').toLowerCase().includes(term) ||
          (e.tags ?? []).some(t => t.includes(term)) ||
          String(e.amount).includes(term),
      );
    }
    return rows;
  }, [transactions, range, type, category, account, search]);

  const totals = useMemo(() => calculateTotals(filtered), [filtered]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const hasFilters = type !== 'All' || category !== 'All' || account !== 'All' || search !== '' || range.key !== 'all';

  const reset = (fn: () => void) => {
    fn();
    setPage(1);
    setSelected(new Set());
  };

  /** Toast with an Undo button that puts the removed rows back with their original ids */
  const toastUndo = (gone: Transaction[]) => {
    if (!gone.length) return;
    showToast({
      body: gone.length === 1 ? 'Transaction deleted' : `${gone.length} transactions deleted`,
      uniqueID: 'tx-deleted',
      isAutoHide: true,
      autoHideDuration: 8000,
      endContent: (
        <Button
          label="Undo"
          variant="secondary"
          size="sm"
          onClick={async () => {
            await restore(gone);
            showToast({body: 'Restored', uniqueID: 'tx-restored'});
          }}
        />
      ),
    });
  };

  const askDelete = (id: number) => {
    const t = transactions.find(e => e.id === id);
    confirm.show({
      title: 'Delete this transaction?',
      description: t ? `"${t.desc}" (${formatMoney(t.amount)}) will be removed. You can undo this right after.` : 'You can undo this right after.',
      actionLabel: 'Delete',
      onAction: async () => {
        confirm.hide();
        const gone = await remove(id);
        toastUndo(gone ? [gone] : []);
      },
    });
  };

  const askClearAll = () =>
    confirm.show({
      title: 'Delete ALL transactions?',
      description: `All ${transactions.length} transactions will be removed permanently. Download a backup first (Settings) if you might need them. This cannot be undone.`,
      actionLabel: 'Delete everything',
      onAction: async () => {
        confirm.hide();
        await clearAll();
        showToast({body: 'All transactions deleted', uniqueID: 'tx-cleared'});
      },
    });

  const exportPDF = async () => {
    const extra: string[] = [];
    if (type !== 'All') extra.push(`Type: ${type}`);
    if (category !== 'All') extra.push(`Category: ${category}`);
    if (search.trim()) extra.push(`Search: "${search.trim()}"`);
    try {
      await downloadPDF({transactions: filtered, periodLabel: rangeLabel(range), filters: extra});
    } catch (e) {
      console.error(e);
      showToast({body: 'Could not create the PDF', type: 'error', uniqueID: 'pdf-error'});
    }
  };

  return (
    <PageFrame
      title="Transactions"
      subtitle="Every rupee in and out."
      actions={
        <HStack gap={2} vAlign="center">
          <DropdownMenu
            hasChevron={false}
            button={{label: 'More actions', icon: <Icon icon={EllipsisHorizontalIcon} />, isIconOnly: true, variant: 'secondary'}}
            alignment="end"
            items={[
              {label: 'Export CSV', icon: ArrowDownTrayIcon, onClick: () => exportCSV(transactions, accounts)},
              {label: 'Download PDF report', icon: DocumentArrowDownIcon, onClick: exportPDF},
              {label: 'Import bank statement (PDF)…', icon: DocumentTextIcon, onClick: openStatementImport},
              {label: 'Restore from Kaasu export…', icon: ArrowUpTrayIcon, onClick: openImport},
              {type: 'divider'},
              {label: 'Delete all transactions', icon: TrashIcon, variant: 'destructive', onClick: askClearAll},
            ]}
          />
          <Button label="Add transaction" variant="primary" icon={<Icon icon={PlusIcon} />} onClick={() => openTransaction()} />
        </HStack>
      }>
      <Card>
        <VStack gap={4}>
          <HStack gap={3} vAlign="end" wrap="wrap">
            <StackItem size="fill">
              <TextInput
                label="Search transactions"
                isLabelHidden
                type="search"
                startIcon="search"
                placeholder="Search description, tag, note or amount…"
                hasClear
                value={search}
                onChange={v => reset(() => setSearch(v))}
              />
            </StackItem>
            <Selector
              label="Type"
              isLabelHidden
              value={type}
              options={TYPE_OPTIONS}
              onChange={v => reset(() => { setType((v ?? 'All') as 'All' | TxType); setCategory('All'); })}
            />
            <Selector label="Category" isLabelHidden value={category} options={categoryOptions} onChange={v => reset(() => setCategory(v ?? 'All'))} />
            {accounts.length > 1 ? <Selector label="Account" isLabelHidden value={account} options={accountOptions} onChange={v => reset(() => setAccount(v ?? 'All'))} /> : null}
            <RangeFilter range={range} onChange={r => reset(() => setRange(r))} options={['30', '90', '365', 'all', 'custom']} />
            {hasFilters ? (
              <Button
                label="Clear filters"
                variant="ghost"
                onClick={() => reset(() => { setType('All'); setCategory('All'); setAccount('All'); setSearch(''); setRange({key: 'all'}); })}
              />
            ) : null}
          </HStack>

          <HStack gap={4} wrap="wrap">
            <Text type="supporting" color="secondary">
              {filtered.length} transaction{filtered.length === 1 ? '' : 's'}
            </Text>
            <Text type="supporting" color="secondary" hasTabularNumbers>
              In {formatMoney(totals.totalIncome)} · Out {formatMoney(totals.totalExpense)}
            </Text>
          </HStack>

          <TransactionList
            rows={visible}
            onEdit={openTransaction}
            onDelete={askDelete}
            selection={{selectedKeys: selected, setSelectedKeys: setSelected}}
            bulkActions={ids => (
              <HStack gap={2}>
                <DropdownMenu
                  button={{label: 'Set category', variant: 'secondary', size: 'sm'}}
                  items={categories
                    .filter(c => c.kind === 'expense' || c.kind === 'income')
                    .map(c => ({
                      label: `${c.icon} ${c.name} (${c.kind})`,
                      onClick: async () => {
                        const targets = ids.filter(id => transactions.find(t => t.id === id)?.type === c.kind);
                        if (!targets.length) {
                          showToast({body: `None of the selected rows are ${c.kind}`, uniqueID: 'bulk-none'});
                          return;
                        }
                        await updateMany(targets, {category: c.name});
                        setSelected(new Set());
                        showToast({body: `Updated ${targets.length} transaction${targets.length === 1 ? '' : 's'}`, uniqueID: 'bulk-cat'});
                      },
                    }))}
                />
                {accounts.length > 1 ? (
                  <DropdownMenu
                    button={{label: 'Move to account', variant: 'secondary', size: 'sm'}}
                    items={accounts.map(a => ({
                      label: a.name,
                      onClick: async () => {
                        const targets = ids.filter(id => transactions.find(t => t.id === id)?.type !== 'transfer');
                        await updateMany(targets, {accountId: a.id});
                        setSelected(new Set());
                        showToast({body: `Moved ${targets.length} to ${a.name}`, uniqueID: 'bulk-acc'});
                      },
                    }))}
                  />
                ) : null}
                <Button
                  label="Delete"
                  variant="destructive"
                  size="sm"
                  icon={<Icon icon={TrashIcon} />}
                  onClick={() =>
                    confirm.show({
                      title: `Delete ${ids.length} transaction${ids.length === 1 ? '' : 's'}?`,
                      description: 'You can undo this right after.',
                      actionLabel: 'Delete',
                      onAction: async () => {
                        confirm.hide();
                        setSelected(new Set());
                        toastUndo(await removeMany(ids));
                      },
                    })
                  }
                />
              </HStack>
            )}
            emptyTitle={hasFilters ? 'No matching transactions' : 'No transactions yet'}
            emptyDescription={hasFilters ? 'Try a different filter or search term.' : 'Add your first transaction to get started.'}
          />

          {filtered.length > 10 ? (
            <Pagination
              page={safePage}
              onChange={setPage}
              totalItems={filtered.length}
              pageSize={pageSize}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageSizeChange={s => {
                setPageSize(s);
                setPage(1);
              }}
              variant="pages"
              size="sm"
            />
          ) : null}
        </VStack>
      </Card>
      {confirm.element}
    </PageFrame>
  );
}
