import {useMemo, useState} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {Button} from '@astryxdesign/core/Button';
import {Icon} from '@astryxdesign/core/Icon';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {Badge} from '@astryxdesign/core/Badge';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Banner} from '@astryxdesign/core/Banner';
import {MultiSelector} from '@astryxdesign/core/MultiSelector';
import {
  ArrowTrendingUpIcon,
  BanknotesIcon,
  BellAlertIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  LightBulbIcon,
  PlusIcon,
  ScaleIcon,
  SparklesIcon,
  WalletIcon,
} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {KpiCard} from '../components/KpiCard';
import {RangeFilter} from '../components/RangeFilter';
import {TransactionList} from '../components/TransactionList';
import {CategoryDonut, SpendingChart} from '../charts/Charts';
import {SplitGrid} from '../components/SplitGrid';
import {SERIES_BADGE} from '../charts/shared';
import {useStore} from '../state/store';
import {useUI} from '../state/ui';
import {categoryKey, type DateRange} from '../lib/types';
import {filterByRange} from '../lib/dates';
import {formatMoney, formatSigned} from '../lib/format';
import {budgetRows, calculateTotals, dailyTrend, expenseByCategory, monthlyComparison} from '../lib/stats';
import {buildInsights} from '../lib/insights';
import {billStatus, dueLabel} from '../lib/bills';
import {formatDate} from '../lib/dates';

export function Dashboard() {
  const {expenses, budgets, categories: allCategories, bills, goals} = useStore();
  const {openTransaction} = useUI();
  const [range, setRange] = useState<DateRange>({key: 'current_month'});
  /** Chosen categories as category keys; empty means every category */
  const [picked, setPicked] = useState<string[]>([]);

  const categoryOptions = useMemo(() => {
    const section = (kind: 'expense' | 'income', title: string) => ({
      type: 'section' as const,
      title,
      options: allCategories.filter(c => c.kind === kind).map(c => ({value: c.key, label: `${c.icon} ${c.name}`})),
    });
    return [section('expense', 'Spending'), section('income', 'Income')].filter(s => s.options.length > 0);
  }, [allCategories]);
  // Drop picks whose category no longer exists (deleted or renamed elsewhere)
  const activePicks = useMemo(() => picked.filter(k => allCategories.some(c => c.key === k)), [picked, allCategories]);
  const filtered = activePicks.length > 0;
  const scoped = useMemo(
    () => (filtered ? expenses.filter(t => t.type !== 'transfer' && activePicks.includes(categoryKey(t.type, t.category))) : expenses),
    [expenses, activePicks, filtered],
  );
  const pickedExpenseNames = useMemo(() => allCategories.filter(c => c.kind === 'expense' && activePicks.includes(c.key)).map(c => c.name), [allCategories, activePicks]);

  const data = useMemo(() => filterByRange(scoped, range), [scoped, range]);
  const totals = useMemo(() => calculateTotals(data), [data]);
  const trend = useMemo(() => dailyTrend(data, range), [data, range]);
  const categories = useMemo(() => expenseByCategory(data), [data]);
  const comparison = useMemo(() => monthlyComparison(scoped), [scoped]);
  const budgetsPreview = useMemo(
    () =>
      budgetRows(expenses, budgets, filtered ? pickedExpenseNames : allCategories.filter(c => c.kind === 'expense').map(c => c.name), false)
        .filter(b => b.limit > 0)
        .sort((a, b) => b.percent - a.percent)
        .slice(0, 4),
    [expenses, budgets, allCategories, filtered, pickedExpenseNames],
  );
  const colorOf = (name: string, i: number) => allCategories.find(c => c.kind === 'expense' && c.name === name)?.color ?? i;
  const recent = useMemo(() => data.slice(0, 6), [data]);
  const insights = useMemo(
    () => buildInsights(expenses, budgets, allCategories.filter(c => c.kind === 'expense').map(c => c.name)).slice(0, 4),
    [expenses, budgets, allCategories],
  );
  const upcoming = useMemo(
    () =>
      bills
        .map(b => ({b, ...billStatus(b)}))
        .filter(x => x.status !== 'paid')
        .sort((a, c) => a.days - c.days)
        .slice(0, 4),
    [bills],
  );
  const attention = upcoming.filter(x => x.status === 'overdue' || x.status === 'today' || x.status === 'soon');
  const activeGoals = goals.filter(g => g.saved < g.target).slice(0, 3);
  const savingsRate = totals.totalIncome > 0 ? Math.max(0, (totals.balance / totals.totalIncome) * 100) : 0;

  const insight = !comparison.hasPrevious
    ? 'No data from last month to compare yet.'
    : comparison.diff > 0
      ? `${formatMoney(comparison.diff)} more saved than last month. Great going!`
      : comparison.diff < 0
        ? `${formatMoney(Math.abs(comparison.diff))} less saved than last month. Keep an eye on spending.`
        : 'Saving exactly as much as last month.';

  return (
    <PageFrame
      title="Dashboard"
      subtitle={filtered ? `Showing ${activePicks.length} categor${activePicks.length === 1 ? 'y' : 'ies'}` : 'Your money at a glance.'}
      actions={
        <HStack gap={2} vAlign="center" wrap="wrap">
          <MultiSelector
            label="Categories"
            isLabelHidden
            options={categoryOptions}
            value={activePicks}
            onChange={setPicked}
            placeholder="All categories"
            hasSearch
            formatValue={items => (items.length === 1 ? items[0].label : `${items.length} categories`)}
          />
          {filtered ? <Button label="Clear" variant="ghost" onClick={() => setPicked([])} /> : null}
          <RangeFilter range={range} onChange={setRange} options={['current_month', '30', '90', 'all', 'custom']} />
        </HStack>
      }>
      {attention.length > 0 ? (
        <Banner
          status={attention.some(x => x.status === 'overdue') ? 'error' : 'warning'}
          title={`${attention.length} bill${attention.length === 1 ? '' : 's'} need${attention.length === 1 ? 's' : ''} attention`}
          description={
            <>
              {attention
                .slice(0, 3)
                .map(x => `${x.b.name} (${dueLabel(x.days).toLowerCase()})`)
                .join(', ')}
              {'. '}
              <Link href="#/bills">Open bills</Link>
            </>
          }
        />
      ) : null}

      <Grid columns={{minWidth: 160, max: 4, repeat: 'fit'}} gap={4}>
        <KpiCard label="Income" amount={totals.totalIncome} format={formatMoney} icon={ArrowTrendingUpIcon} tone="success" />
        <KpiCard label="Spent" amount={totals.totalExpense} format={formatMoney} icon={WalletIcon} tone="error" />
        <KpiCard label="Balance" amount={totals.balance} format={formatSigned} icon={ScaleIcon} hint={`${Math.round(savingsRate)}% of income saved`} />
        <KpiCard
          label="Vs last month"
          value={comparison.hasPrevious ? formatSigned(comparison.diff) : 'N/A'}
          icon={SparklesIcon}
          hint={insight}
        />
      </Grid>

      <SplitGrid
        main={<Card>
            <VStack gap={4}>
              <VStack gap={0.5}>
                <Heading level={3} accessibilityLevel={2}>
                  Spending trend
                </Heading>
                <Text type="supporting" color="secondary">
                  Daily spending
                </Text>
              </VStack>
              {data.length === 0 ? (
                <EmptyState
                  icon={<Icon icon={BanknotesIcon} size="lg" />}
                  title="Nothing to chart yet"
                  description="Add a transaction to see your spending trend."
                  actions={<Button label="Add transaction" variant="primary" icon={<Icon icon={PlusIcon} />} onClick={() => openTransaction()} />}
                  isCompact
                />
              ) : (
                <SpendingChart data={trend} />
              )}
            </VStack>
          </Card>}
        side={<Card>
            <VStack gap={4}>
              <VStack gap={0.5}>
                <Heading level={3} accessibilityLevel={2}>
                  Spending by category
                </Heading>
                <Text type="supporting" color="secondary">
                  {formatMoney(totals.totalExpense)} in total
                </Text>
              </VStack>
              {categories.length === 0 ? (
                <EmptyState title="No expenses in this period" isCompact />
              ) : (
                <VStack gap={3}>
                  <CategoryDonut data={categories} height={200} colorOf={colorOf} />
                  <List density="compact">
                    {categories.slice(0, 5).map((c, i) => (
                      <ListItem
                        key={c.name}
                        label={<Badge label={c.name} variant={SERIES_BADGE[colorOf(c.name, i) % SERIES_BADGE.length]} />}
                        endContent={
                          <HStack gap={2} vAlign="center">
                            <Text type="supporting" color="secondary" hasTabularNumbers>
                              {c.percent.toFixed(0)}%
                            </Text>
                            <Text weight="semibold" hasTabularNumbers>
                              {formatMoney(c.value)}
                            </Text>
                          </HStack>
                        }
                      />
                    ))}
                  </List>
                </VStack>
              )}
            </VStack>
          </Card>}
      />

      <SplitGrid
        main={<Card>
            <VStack gap={3}>
              <HStack hAlign="between" vAlign="center">
                <Heading level={3} accessibilityLevel={2}>
                  Recent transactions
                </Heading>
                <Link href="#/transactions">View all</Link>
              </HStack>
              <TransactionList hideType rows={recent} emptyTitle="No transactions yet" emptyDescription="Press A or use Add transaction to log your first one." />
            </VStack>
          </Card>}
        side={<Card>
            <VStack gap={4}>
              <HStack hAlign="between" vAlign="center">
                <Heading level={3} accessibilityLevel={2}>
                  Budgets this month
                </Heading>
                <Link href="#/budget">Manage</Link>
              </HStack>
              {budgetsPreview.length === 0 ? (
                <EmptyState title="No budgets set" description="Set monthly limits to stay on track." isCompact />
              ) : (
                <VStack gap={4}>
                  {budgetsPreview.map(b => (
                    <VStack key={b.category} gap={1}>
                      <HStack hAlign="between">
                        <Text weight="semibold">{b.category}</Text>
                        <Text type="supporting" color="secondary" hasTabularNumbers>
                          {formatMoney(b.spent)} / {formatMoney(b.adjustedLimit)}
                        </Text>
                      </HStack>
                      <ProgressBar
                        label={`${b.category} budget used`}
                        isLabelHidden
                        value={Math.min(b.percent, 100)}
                        variant={b.percent >= 100 ? 'error' : b.percent >= 80 ? 'warning' : 'success'}
                      />
                    </VStack>
                  ))}
                </VStack>
              )}
            </VStack>
          </Card>}
      />

      <Grid columns={{minWidth: 360, max: 2}} gap={4}>
        <Card>
          <VStack gap={3}>
            <Heading level={3} accessibilityLevel={2}>
              Insights
            </Heading>
            {insights.length === 0 ? (
              <EmptyState icon={<Icon icon={LightBulbIcon} size="lg" />} title="No insights yet" description="Log a few weeks of spending and patterns will show up here." isCompact />
            ) : (
              <List hasDividers>
                {insights.map(i => (
                  <ListItem
                    key={i.id}
                    startContent={<Icon icon={i.tone === 'warn' ? ExclamationTriangleIcon : i.tone === 'good' ? CheckCircleIcon : LightBulbIcon} color="secondary" />}
                    label={i.title}
                    description={i.body}
                  />
                ))}
              </List>
            )}
          </VStack>
        </Card>
        <Card>
          <VStack gap={4}>
            <HStack hAlign="between" vAlign="center">
              <Heading level={3} accessibilityLevel={2}>
                Coming up
              </Heading>
              <Link href="#/bills">Bills</Link>
            </HStack>
            {upcoming.length === 0 && activeGoals.length === 0 ? (
              <EmptyState icon={<Icon icon={BellAlertIcon} size="lg" />} title="Nothing scheduled" description="Add bills and goals to see them here." isCompact />
            ) : (
              <VStack gap={4}>
                {upcoming.length > 0 ? (
                  <List density="compact">
                    {upcoming.map(x => (
                      <ListItem
                        key={x.b.id}
                        label={x.b.name}
                        description={`${dueLabel(x.days)} · ${formatDate(x.b.due)}`}
                        endContent={<Text weight="semibold" hasTabularNumbers>{formatMoney(x.b.amount)}</Text>}
                      />
                    ))}
                  </List>
                ) : null}
                {activeGoals.map(g => (
                  <VStack key={g.id} gap={1}>
                    <HStack hAlign="between">
                      <Text weight="semibold">
                        {g.icon} {g.name}
                      </Text>
                      <Text type="supporting" color="secondary" hasTabularNumbers>
                        {formatMoney(g.saved)} / {formatMoney(g.target)}
                      </Text>
                    </HStack>
                    <ProgressBar label={`${g.name} progress`} isLabelHidden value={Math.min(100, (g.saved / g.target) * 100)} variant="neutral" />
                  </VStack>
                ))}
              </VStack>
            )}
          </VStack>
        </Card>
      </Grid>
    </PageFrame>
  );
}
