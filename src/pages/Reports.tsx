import {useMemo, useState, type ReactNode} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Heading, Text} from '@astryxdesign/core/Text';
import {List, ListItem} from '@astryxdesign/core/List';
import {Badge} from '@astryxdesign/core/Badge';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Icon} from '@astryxdesign/core/Icon';
import {CalendarDaysIcon, ChartPieIcon, PercentBadgeIcon, TrophyIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {KpiCard} from '../components/KpiCard';
import {RangeFilter} from '../components/RangeFilter';
import {SplitGrid} from '../components/SplitGrid';
import {DailyBars, MonthlyBars, SavingsChart} from '../charts/Charts';
import {SERIES_BADGE} from '../charts/shared';
import {useStore} from '../state/store';
import type {DateRange} from '../lib/types';
import {formatMoney} from '../lib/format';
import {dailyTrend, monthlySeries, reportKpis} from '../lib/stats';
import {detectSubscriptions} from '../lib/insights';
import {formatDate} from '../lib/dates';
import {ArrowPathIcon} from '@heroicons/react/24/outline';

function ChartCard({title, subtitle, legend, children}: {title: string; subtitle: string; legend?: ReactNode; children: ReactNode}) {
  return (
    <Card>
      <VStack gap={4}>
        <HStack hAlign="between" vAlign="start" wrap="wrap" gap={2}>
          <VStack gap={0.5}>
            <Heading level={3} accessibilityLevel={2}>
              {title}
            </Heading>
            <Text type="supporting" color="secondary">
              {subtitle}
            </Text>
          </VStack>
          {legend}
        </HStack>
        {children}
      </VStack>
    </Card>
  );
}

export function Reports() {
  const {expenses, categories: allCategories} = useStore();
  const [range, setRange] = useState<DateRange>({key: 'current_month'});

  const kpis = useMemo(() => reportKpis(expenses, range), [expenses, range]);
  const trend = useMemo(() => dailyTrend(kpis.data, range), [kpis.data, range]);
  const months = useMemo(() => monthlySeries(expenses, 6), [expenses]);
  const subs = useMemo(() => detectSubscriptions(expenses), [expenses]);
  const subsMonthly = subs.reduce((s, x) => s + x.monthlyCost, 0);
  const empty = kpis.data.length === 0;
  const noData = <EmptyState icon={<Icon icon={ChartPieIcon} size="lg" />} title="No data in this period" description="Pick a wider date range." isCompact />;

  return (
    <PageFrame title="Reports" subtitle="Trends, patterns and where your money goes." actions={<RangeFilter range={range} onChange={setRange} />}>
      <Grid columns={{minWidth: 160, max: 4, repeat: 'fit'}} gap={4}>
        <KpiCard
          label="Savings rate"
          value={`${Math.round(kpis.savingsRate)}%`}
          icon={PercentBadgeIcon}
          tone={kpis.savingsRate >= 20 ? 'success' : 'default'}
          hint={kpis.totalIncome > 0 ? `${formatMoney(Math.max(0, kpis.balance))} saved of ${formatMoney(kpis.totalIncome)}` : 'No income in this period'}
        />
        <KpiCard
          label="Top expense"
          value={kpis.topCategory ?? 'N/A'}
          icon={TrophyIcon}
          hint={kpis.categories[0] ? `${formatMoney(kpis.categories[0].value)} · ${kpis.categories[0].percent.toFixed(0)}% of spending` : undefined}
        />
        <KpiCard label="Avg. daily spend" amount={kpis.avgDaily} format={formatMoney} icon={CalendarDaysIcon} hint={`Over ${kpis.days} day${kpis.days === 1 ? '' : 's'}`} />
        <KpiCard label="Total spent" amount={kpis.totalExpense} format={formatMoney} icon={ChartPieIcon} tone="error" hint={`Income ${formatMoney(kpis.totalIncome)}`} />
      </Grid>

      <Grid columns={{minWidth: 360, max: 2}} gap={4}>
        <ChartCard
          title="Income vs expense"
          subtitle="Last 6 months"
          legend={
            <HStack gap={2}>
              <Badge label="Income" variant="green" />
              <Badge label="Expense" variant="red" />
            </HStack>
          }>
          <MonthlyBars data={months} />
        </ChartCard>
        <ChartCard title="Savings over time" subtitle="Running income minus expense in this period">
          {empty ? noData : <SavingsChart data={trend} />}
        </ChartCard>
      </Grid>

      <SplitGrid
        main={
          <ChartCard title="Daily spending" subtitle="Spot the expensive days">
            {empty ? noData : <DailyBars data={trend} />}
          </ChartCard>
        }
        side={
          <Card>
            <VStack gap={4}>
              <Heading level={3} accessibilityLevel={2}>
                Category breakdown
              </Heading>
              {kpis.categories.length === 0 ? (
                <EmptyState title="No expenses in this period" isCompact />
              ) : (
                <List density="spacious">
                  {kpis.categories.map((c, i) => (
                    <ListItem
                      key={c.name}
                      label={<Badge label={c.name} variant={SERIES_BADGE[(allCategories.find(x => x.kind === 'expense' && x.name === c.name)?.color ?? i) % SERIES_BADGE.length]} />}
                      description={<ProgressBar label={`${c.name} share of spending`} isLabelHidden value={c.percent} variant="neutral" />}
                      endContent={
                        <VStack gap={0} hAlign="end">
                          <Text weight="semibold" hasTabularNumbers>
                            {formatMoney(c.value)}
                          </Text>
                          <Text type="supporting" color="secondary" hasTabularNumbers>
                            {c.percent.toFixed(1)}%
                          </Text>
                        </VStack>
                      }
                    />
                  ))}
                </List>
              )}
            </VStack>
          </Card>
        }
      />

      <Card>
        <VStack gap={4}>
          <HStack hAlign="between" vAlign="start" wrap="wrap" gap={2}>
            <VStack gap={0.5}>
              <Heading level={3} accessibilityLevel={2}>
                Subscriptions and repeating charges
              </Heading>
              <Text type="supporting" color="secondary">
                Found automatically: same name, similar amount, steady schedule (3 or more charges)
              </Text>
            </VStack>
            {subs.length > 0 ? (
              <Text weight="semibold" hasTabularNumbers>
                {formatMoney(Math.round(subsMonthly))} / month · {formatMoney(Math.round(subsMonthly * 12))} / year
              </Text>
            ) : null}
          </HStack>
          {subs.length === 0 ? (
            <EmptyState icon={<Icon icon={ArrowPathIcon} size="lg" />} title="No repeating charges found yet" description="Once something is charged three times on a steady schedule, it appears here." isCompact />
          ) : (
            <List hasDividers>
              {subs.map(x => (
                <ListItem
                  key={x.key}
                  label={x.name}
                  description={`${x.category} · ${x.cadence} · ${x.count} charges · next around ${formatDate(x.nextDate)}`}
                  endContent={
                    <VStack gap={0} hAlign="end">
                      <Text weight="semibold" hasTabularNumbers>
                        {formatMoney(x.amount)}
                      </Text>
                      <Text type="supporting" color="secondary" hasTabularNumbers>
                        {formatMoney(Math.round(x.yearlyCost))} / year
                      </Text>
                    </VStack>
                  }
                />
              ))}
            </List>
          )}
        </VStack>
      </Card>
    </PageFrame>
  );
}
