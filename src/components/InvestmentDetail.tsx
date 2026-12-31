import {useMemo, type ReactNode} from 'react';
import {Grid} from '@astryxdesign/core/Grid';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {List, ListItem} from '@astryxdesign/core/List';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {Heading, Text} from '@astryxdesign/core/Text';
import {ArrowTrendingUpIcon, BanknotesIcon, CalendarDaysIcon, ChartBarIcon} from '@heroicons/react/24/outline';
import {KpiCard} from './KpiCard';
import {SplitGrid} from './SplitGrid';
import {InvestmentValueChart, ReturnChart} from '../charts/Charts';
import type {Investment} from '../lib/types';
import {formatDate} from '../lib/dates';
import {formatMoney, formatSigned} from '../lib/format';
import {describeDuration, formatPercent, historySeries, holdingStats, kindInfo} from '../lib/investments';

interface Props {
  investment: Investment;
  /** Value of the whole portfolio, to show this holding's share of it */
  portfolioValue: number;
}

function Fact({label, children}: {label: string; children: ReactNode}) {
  return (
    <ListItem
      label={<Text color="secondary">{label}</Text>}
      endContent={
        <Text weight="semibold" hasTabularNumbers>
          {children}
        </Text>
      }
    />
  );
}

/** The body of the page for one holding: how it is doing, how it got there, and the facts behind it. */
export function InvestmentDetail({investment: i, portfolioValue}: Props) {
  const kind = kindInfo(i.kind);
  const stats = useMemo(() => holdingStats(i, portfolioValue), [i, portfolioValue]);
  const series = useMemo(() => historySeries(i), [i]);
  const updates = useMemo(
    () =>
      series
        .map((p, idx) => {
          const prev = idx > 0 ? series[idx - 1] : undefined;
          return {
            ...p,
            change: prev ? p.value - prev.value : null,
            changePct: prev && prev.value > 0 ? ((p.value - prev.value) / prev.value) * 100 : null,
          };
        })
        .reverse(),
    [series],
  );
  const up = stats.gain >= 0;

  return (
    <VStack gap={5}>
      <Grid columns={{minWidth: 170, max: 4, repeat: 'fit'}} gap={4}>
        <KpiCard label="Value now" amount={i.currentValue} format={formatMoney} icon={ChartBarIcon} hint={`Updated ${formatDate(i.updatedAt)}`} />
        <KpiCard label="Invested" amount={i.invested} format={formatMoney} icon={BanknotesIcon} hint={`Since ${formatDate(i.startDate)}`} />
        <KpiCard
          label="Profit or loss"
          amount={stats.gain}
          format={formatSigned}
          icon={ArrowTrendingUpIcon}
          tone={up ? 'success' : 'error'}
          badge={{label: formatPercent(stats.percent), variant: up ? 'success' : 'error'}}
          hint="On what you put in"
        />
        <KpiCard
          label="Yearly return (approx.)"
          value={stats.annualised != null ? formatPercent(stats.annualised) : 'Too early'}
          icon={CalendarDaysIcon}
          hint={stats.annualised != null ? 'Assumes everything went in on the start date' : 'Shown once it has been held 30 days'}
        />
      </Grid>

      <SplitGrid
        main={
          <VStack gap={4}>
            <Card>
              <VStack gap={3}>
                <VStack gap={0.5}>
                  <Heading level={3} accessibilityLevel={2}>
                    Value over time
                  </Heading>
                  <Text type="supporting" color="secondary">
                    Solid is what it is worth, dashed is what you put in
                  </Text>
                </VStack>
                {series.length < 2 ? (
                  <EmptyState title="Not enough updates yet" description="Update the value now and then, and the trend builds up here." isCompact />
                ) : (
                  <InvestmentValueChart data={series} height={260} />
                )}
              </VStack>
            </Card>
            {series.length >= 2 ? (
              <Card>
                <VStack gap={3}>
                  <VStack gap={0.5}>
                    <Heading level={3} accessibilityLevel={2}>
                      Return at each update
                    </Heading>
                    <Text type="supporting" color="secondary">
                      Profit or loss as a percentage of what had been put in
                    </Text>
                  </VStack>
                  <ReturnChart data={series} height={200} />
                </VStack>
              </Card>
            ) : null}
          </VStack>
        }
        side={
          <Card>
            <VStack gap={4}>
              <Heading level={3} accessibilityLevel={2}>
                Details
              </Heading>
              <List density="compact" hasDividers>
                <Fact label="Type">{kind.icon} {kind.label}</Fact>
                <Fact label="Started">{formatDate(i.startDate)}</Fact>
                <Fact label="Held for">{describeDuration(stats.daysHeld)}</Fact>
                <Fact label="Share of portfolio">{stats.share.toFixed(1)}%</Fact>
                {i.units ? <Fact label="Units">{String(i.units)}</Fact> : null}
                {stats.unitCost != null ? <Fact label="Average cost per unit">{formatMoney(stats.unitCost)}</Fact> : null}
                {stats.unitValue != null ? <Fact label="Value per unit">{formatMoney(stats.unitValue)}</Fact> : null}
                {i.maturityDate ? <Fact label="Matures on">{formatDate(i.maturityDate)}</Fact> : null}
              </List>
              {stats.maturity ? (
                <VStack gap={2}>
                  <HStack hAlign="between">
                    <Text weight="semibold">{stats.maturity.daysLeft > 0 ? 'Time to maturity' : 'Matured'}</Text>
                    <Text type="supporting" color="secondary">
                      {stats.maturity.daysLeft > 0 ? `${describeDuration(stats.maturity.daysLeft)} left` : 'Done'}
                    </Text>
                  </HStack>
                  <ProgressBar label="Progress to maturity" isLabelHidden value={stats.maturity.progress} variant={stats.maturity.daysLeft > 0 ? 'neutral' : 'success'} />
                </VStack>
              ) : null}
              {i.notes ? (
                <VStack gap={1}>
                  <Text weight="semibold">Notes</Text>
                  <Text color="secondary">{i.notes}</Text>
                </VStack>
              ) : null}
            </VStack>
          </Card>
        }
      />

      <Card>
        <VStack gap={3}>
          <Heading level={3} accessibilityLevel={2}>
            Update history
          </Heading>
          <List hasDividers density="compact">
            {updates.map(u => (
              <ListItem
                key={u.date}
                label={formatDate(u.date)}
                description={u.change == null ? 'First entry' : `${formatSigned(u.change)}${u.changePct != null ? ` (${formatPercent(u.changePct)})` : ''} since the update before`}
                endContent={
                  <Text weight="semibold" hasTabularNumbers>
                    {formatMoney(u.value)}
                  </Text>
                }
              />
            ))}
          </List>
        </VStack>
      </Card>
    </VStack>
  );
}
