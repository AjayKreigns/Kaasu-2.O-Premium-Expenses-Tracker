import {useEffect, useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Dialog} from '@astryxdesign/core/Dialog';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {FormLayout} from '@astryxdesign/core/FormLayout';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {RowMenu} from '../components/RowMenu';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Selector} from '@astryxdesign/core/Selector';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Table, pixel, proportional} from '@astryxdesign/core/Table';
import type {TableColumn} from '@astryxdesign/core/Table';
import {Heading, Text} from '@astryxdesign/core/Text';
import {useImperativeAlertDialog} from '@astryxdesign/core/AlertDialog';
import {useMediaQuery} from '@astryxdesign/core/hooks';
import {useToast} from '@astryxdesign/core/Toast';
import {ArrowLeftIcon, ArrowTrendingUpIcon, BanknotesIcon, ChartBarIcon, PlusIcon, PresentationChartLineIcon, ScaleIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {KpiCard, formatCount} from '../components/KpiCard';
import {DialogFrame} from '../components/DialogFrame';
import {InvestmentDialog} from '../components/InvestmentDialog';
import {InvestmentDetail} from '../components/InvestmentDetail';
import {SplitGrid} from '../components/SplitGrid';
import {CategoryDonut} from '../charts/Charts';
import {SERIES_BADGE} from '../charts/shared';
import {useStore} from '../state/store';
import {INVESTMENT_KINDS, type Investment} from '../lib/types';
import {formatDate, todayISO} from '../lib/dates';
import {currencySymbol, formatMoney, formatSigned} from '../lib/format';
import {allocationByKind, formatPercent, kindInfo, portfolioSummary, returnOf, withValue} from '../lib/investments';

interface Row extends Record<string, unknown>, Investment {
  rowId: string;
}

type Action = {id: number; mode: 'value' | 'add'} | null;

/** '#/investments/12' opens that holding as its own page; '#/investments' is the list. */
const readDetailId = () => {
  const m = /^#\/investments\/(\d+)/.exec(window.location.hash);
  return m ? Number(m[1]) : null;
};

function useDetailId() {
  const [id, setId] = useState(readDetailId);
  useEffect(() => {
    const onHash = () => setId(readDetailId());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return id;
}

function Return({i}: {i: Investment}) {
  const {gain, percent} = returnOf(i);
  return (
    <VStack gap={0.5}>
      <Badge label={formatPercent(percent)} variant={gain >= 0 ? 'success' : 'error'} />
      <Text type="supporting" color="secondary" hasTabularNumbers>
        {formatSigned(gain)}
      </Text>
    </VStack>
  );
}

export function Investments() {
  const {investments, saveInvestment, removeInvestment} = useStore();
  const confirm = useImperativeAlertDialog();
  const showToast = useToast();
  const isPhone = useMediaQuery('(max-width: 720px)');
  const [dialog, setDialog] = useState<{open: boolean; id?: number}>({open: false});
  const [action, setAction] = useState<Action>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [kindFilter, setKindFilter] = useState('All');
  const detailId = useDetailId();

  const summary = useMemo(() => portfolioSummary(investments), [investments]);
  const allocation = useMemo(() => allocationByKind(investments), [investments]);
  const kindsInUse = useMemo(() => INVESTMENT_KINDS.filter(k => investments.some(i => i.kind === k.value)), [investments]);
  const visible = useMemo(() => (kindFilter === 'All' ? investments : investments.filter(i => i.kind === kindFilter)), [investments, kindFilter]);
  const rows: Row[] = useMemo(() => visible.map(i => ({...i, rowId: String(i.id)})), [visible]);
  const target = action ? investments.find(i => i.id === action.id) : undefined;
  const detail = detailId != null ? investments.find(i => i.id === detailId) : undefined;

  const askDelete = (i: Investment) =>
    confirm.show({
      title: `Delete "${i.name}"?`,
      description: 'The investment and its value history are removed. Your transactions and accounts are not affected.',
      actionLabel: 'Delete',
      onAction: async () => {
        confirm.hide();
        await removeInvestment(i.id!);
        if (detailId != null) window.location.hash = '#/investments';
        showToast({body: 'Investment deleted', uniqueID: 'inv-deleted'});
      },
    });

  const closeAction = () => {
    setAction(null);
    setAmount(null);
  };

  const applyAction = async () => {
    if (!target || !action || amount == null || amount < 0) return;
    if (action.mode === 'add' && amount <= 0) return;
    const today = todayISO();
    if (action.mode === 'value') {
      await saveInvestment(withValue(target, amount, today));
      showToast({body: `${target.name} is now ${formatMoney(amount)}`, uniqueID: 'inv-value'});
    } else {
      await saveInvestment(withValue({...target, invested: target.invested + amount}, target.currentValue + amount, today));
      showToast({body: `Added ${formatMoney(amount)} to ${target.name}`, uniqueID: 'inv-add'});
    }
    closeAction();
  };

  const menu = (i: Investment) => [
    {label: 'Update value', onClick: () => { setAmount(i.currentValue); setAction({id: i.id!, mode: 'value'}); }},
    {label: 'Add money', onClick: () => { setAmount(null); setAction({id: i.id!, mode: 'add'}); }},
    {label: 'Edit', onClick: () => setDialog({open: true, id: i.id})},
    {label: 'Delete', variant: 'destructive' as const, onClick: () => askDelete(i)},
  ];

  const columns: TableColumn<Row>[] = [
    {
      key: 'name',
      header: 'Investment',
      width: proportional(2, {minWidth: 220}),
      renderCell: i => (
        <VStack gap={0.5}>
          <Link color="primary" href={`#/investments/${i.id}`}>
            <Text weight="semibold" maxLines={1}>
              {kindInfo(i.kind).icon} {i.name}
            </Text>
          </Link>
          <Text type="supporting" color="secondary" maxLines={1}>
            {[kindInfo(i.kind).label, i.units ? `${i.units} units` : '', i.maturityDate ? `matures ${formatDate(i.maturityDate)}` : `updated ${formatDate(i.updatedAt)}`].filter(Boolean).join(' · ')}
          </Text>
        </VStack>
      ),
    },
    {key: 'invested', header: 'Invested', width: pixel(130), align: 'end', renderCell: i => <Text hasTabularNumbers>{formatMoney(i.invested)}</Text>},
    {key: 'currentValue', header: 'Value now', width: pixel(130), align: 'end', renderCell: i => <Text weight="semibold" hasTabularNumbers>{formatMoney(i.currentValue)}</Text>},
    {key: 'return', header: 'Return', width: pixel(120), align: 'end', renderCell: i => <Return i={i} />},
    {key: 'actions', header: '', width: pixel(56), align: 'end', renderCell: i => <RowMenu size="sm" label={`Actions for ${i.name}`} items={menu(i)} />},
  ];

  const colorOf = (_name: string, index: number) => index;

  const overlays = (
    <>
      {dialog.open ? <InvestmentDialog isOpen editId={dialog.id} onClose={() => setDialog({open: false})} /> : null}
      <Dialog isOpen={action != null} onOpenChange={open => !open && closeAction()} width={400} purpose="form">
        <DialogFrame
          title={target ? `${kindInfo(target.kind).icon} ${target.name}` : 'Investment'}
          onClose={closeAction}
          footer={
            <>
              <Button label="Cancel" variant="ghost" onClick={closeAction} />
              <Button label={action?.mode === 'add' ? 'Add money' : 'Update value'} variant="primary" isDisabled={amount == null || amount < 0 || (action?.mode === 'add' && amount <= 0)} onClick={applyAction} />
            </>
          }>
          <VStack gap={4}>
            <SegmentedControl
              label="What to change"
              layout="fill"
              value={action?.mode ?? 'value'}
              onChange={v => {
                if (!action || !target) return;
                setAction({...action, mode: v as 'value' | 'add'});
                setAmount(v === 'value' ? target.currentValue : null);
              }}>
              <SegmentedControlItem value="value" label="Update value" />
              <SegmentedControlItem value="add" label="Add money" />
            </SegmentedControl>
            <FormLayout>
              <NumberInput
                label={action?.mode === 'add' ? 'Amount to add' : 'Value today'}
                description={
                  action?.mode === 'add' ? 'Adds to both what you put in and its current value.' : target ? `It was ${formatMoney(target.currentValue)} on ${formatDate(target.updatedAt)}.` : undefined
                }
                units={currencySymbol()}
                value={amount}
                onChange={setAmount}
                hasAutoFocus
              />
            </FormLayout>
          </VStack>
        </DialogFrame>
      </Dialog>
      {confirm.element}
    </>
  );

  if (detail) {
    const info = kindInfo(detail.kind);
    return (
      <PageFrame
        title={`${info.icon} ${detail.name}`}
        subtitle={`${info.label} · started ${formatDate(detail.startDate)}`}
        actions={
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Button label="All investments" variant="ghost" icon={<Icon icon={ArrowLeftIcon} />} href="#/investments" />
            <RowMenu
              label={`More actions for ${detail.name}`}
              items={[
                {label: 'Edit details', onClick: () => setDialog({open: true, id: detail.id})},
                {label: 'Delete', variant: 'destructive', onClick: () => askDelete(detail)},
              ]}
            />
            <Button label="Add money" variant="secondary" onClick={() => { setAmount(null); setAction({id: detail.id!, mode: 'add'}); }} />
            <Button label="Update value" variant="primary" onClick={() => { setAmount(detail.currentValue); setAction({id: detail.id!, mode: 'value'}); }} />
          </HStack>
        }>
        <InvestmentDetail investment={detail} portfolioValue={summary.value} />
        {overlays}
      </PageFrame>
    );
  }

  return (
    <PageFrame
      title="Investments"
      subtitle="Track what you own and how it is doing."
      actions={<Button label="Add investment" variant="primary" icon={<Icon icon={PlusIcon} />} onClick={() => setDialog({open: true})} />}>
      {investments.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Icon icon={PresentationChartLineIcon} size="lg" />}
            title="No investments yet"
            description="Add your mutual funds, stocks, deposits, gold and more. Enter what you put in and what it is worth, and update the value whenever you like."
            actions={<Button label="Add investment" variant="primary" onClick={() => setDialog({open: true})} />}
          />
        </Card>
      ) : (
        <>
          <Grid columns={{minWidth: 160, max: 4, repeat: 'fit'}} gap={4}>
            <KpiCard label="Invested" amount={summary.invested} format={formatMoney} icon={BanknotesIcon} />
            <KpiCard label="Current value" amount={summary.value} format={formatMoney} icon={ChartBarIcon} />
            <KpiCard
              label="Total return"
              amount={summary.gain}
              format={formatSigned}
              icon={ArrowTrendingUpIcon}
              tone={summary.gain >= 0 ? 'success' : 'error'}
              hint={`${formatPercent(summary.percent)} on what you put in`}
            />
            <KpiCard label="Holdings" amount={summary.count} format={formatCount} icon={ScaleIcon} />
          </Grid>

          <SplitGrid
            main={
              <Card>
                <VStack gap={3}>
                  <HStack hAlign="between" vAlign="center" wrap="wrap" gap={3}>
                    <Heading level={3} accessibilityLevel={2}>
                      Holdings
                    </Heading>
                    {kindsInUse.length > 1 ? (
                      <Selector
                        label="Type"
                        isLabelHidden
                        size="sm"
                        value={kindFilter}
                        options={[{value: 'All', label: 'All types'}, ...kindsInUse.map(k => ({value: k.value, label: k.label}))]}
                        onChange={v => setKindFilter(v ?? 'All')}
                      />
                    ) : null}
                  </HStack>
                  {isPhone ? (
                    <List hasDividers>
                      {visible.map(i => (
                        <ListItem
                          key={i.id}
                          label={`${kindInfo(i.kind).icon} ${i.name}`}
                          description={`Invested ${formatMoney(i.invested)} · ${kindInfo(i.kind).label}`}
                          href={`#/investments/${i.id}`}
                          endContent={
                            <HStack gap={1} vAlign="center">
                              <VStack gap={0.5}>
                                <Text weight="semibold" hasTabularNumbers>
                                  {formatMoney(i.currentValue)}
                                </Text>
                                <Return i={i} />
                              </VStack>
                              <RowMenu size="sm" label={`Actions for ${i.name}`} items={menu(i)} />
                            </HStack>
                          }
                        />
                      ))}
                    </List>
                  ) : (
                    <Table<Row> data={rows} columns={columns} idKey="rowId" hasHover dividers="rows" />
                  )}
                </VStack>
              </Card>
            }
            side={
              <Card>
                <VStack gap={4}>
                  <VStack gap={0.5}>
                    <Heading level={3} accessibilityLevel={2}>
                      Allocation
                    </Heading>
                    <Text type="supporting" color="secondary">
                      {formatMoney(summary.value)} across {allocation.length} type{allocation.length === 1 ? '' : 's'}
                    </Text>
                  </VStack>
                  <CategoryDonut data={allocation} height={200} colorOf={colorOf} />
                  <List density="compact">
                    {allocation.map((a, i) => (
                      <ListItem
                        key={a.name}
                        label={<Badge label={a.name} variant={SERIES_BADGE[i % SERIES_BADGE.length]} />}
                        endContent={
                          <HStack gap={2} vAlign="center">
                            <Text type="supporting" color="secondary" hasTabularNumbers>
                              {a.percent.toFixed(0)}%
                            </Text>
                            <Text weight="semibold" hasTabularNumbers>
                              {formatMoney(a.value)}
                            </Text>
                          </HStack>
                        }
                      />
                    ))}
                  </List>
                </VStack>
              </Card>
            }
          />
        </>
      )}

      {overlays}
    </PageFrame>
  );
}
