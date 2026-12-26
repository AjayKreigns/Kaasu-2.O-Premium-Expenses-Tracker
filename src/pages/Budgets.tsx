import {useMemo, useState} from 'react';
import {Badge} from '@astryxdesign/core/Badge';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {Switch} from '@astryxdesign/core/Switch';
import {Heading, Text} from '@astryxdesign/core/Text';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {AdjustmentsHorizontalIcon, ArrowPathIcon, BanknotesIcon, FlagIcon, WalletIcon} from '@heroicons/react/24/outline';
import {PageFrame} from '../components/PageFrame';
import {KpiCard} from '../components/KpiCard';
import {useStore} from '../state/store';
import {useUI} from '../state/ui';
import {formatMoney} from '../lib/format';
import {budgetRows} from '../lib/stats';

export function Budgets() {
  const {expenses, budgets, categories} = useStore();
  const expenseCats = useMemo(() => categories.filter(c => c.kind === 'expense'), [categories]);
  const {openBudgets} = useUI();
  const [rollover, setRollover] = useState(false);

  const rows = useMemo(() => budgetRows(expenses, budgets, expenseCats.map(c => c.name), rollover), [expenses, budgets, expenseCats, rollover]);
  const active = rows.filter(r => r.adjustedLimit > 0);
  const totalLimit = active.reduce((s, r) => s + r.adjustedLimit, 0);
  const totalSpent = active.reduce((s, r) => s + r.spent, 0);
  const hasAny = rows.some(r => r.limit > 0);
  const overall = totalLimit > 0 ? (totalSpent / totalLimit) * 100 : 0;

  return (
    <PageFrame
      title="Budgets"
      subtitle="Set monthly limits and watch your progress."
      actions={<Button label="Set budgets" variant="primary" icon={<Icon icon={AdjustmentsHorizontalIcon} />} onClick={openBudgets} />}>
      {!hasAny ? (
        <Card>
          <EmptyState
            icon={<Icon icon={FlagIcon} size="lg" />}
            title="No budgets yet"
            description="Give each category a monthly limit and Kaasu will show how much is safe to spend each day."
            actions={<Button label="Set budgets" variant="primary" onClick={openBudgets} />}
          />
        </Card>
      ) : (
        <>
          <Grid columns={{minWidth: 160, max: 3, repeat: 'fit'}} gap={4}>
            <KpiCard label="Total budget" amount={totalLimit} format={formatMoney} icon={FlagIcon} />
            <KpiCard label="Spent so far" amount={totalSpent} format={formatMoney} icon={WalletIcon} tone={overall >= 100 ? 'error' : 'default'} hint={`${Math.round(overall)}% of your budget`} />
            <KpiCard label="Remaining" amount={Math.max(0, totalLimit - totalSpent)} format={formatMoney} icon={BanknotesIcon} tone="success" />
          </Grid>

          <Card variant="muted">
            <Switch
              label="Envelope rollover"
              description="Unspent budget from earlier months carries into this month's limit."
              labelIcon={ArrowPathIcon}
              labelPosition="start"
              labelSpacing="spread"
              value={rollover}
              onChange={setRollover}
            />
          </Card>

          <Grid columns={{minWidth: 300, max: 3, repeat: 'fit'}} gap={4}>
            {rows.map(r => {
              const status = r.adjustedLimit === 0 ? null : r.percent >= 100 ? 'error' : r.percent >= 80 ? 'warning' : 'success';
              return (
                <Card key={r.category}>
                  <VStack gap={3}>
                    <HStack hAlign="between" vAlign="center">
                      <Heading level={3} accessibilityLevel={2}>
                        {expenseCats.find(c => c.name === r.category)?.icon} {r.category}
                      </Heading>
                      {status === null ? (
                        <Badge label="No limit" variant="neutral" />
                      ) : (
                        <Badge label={status === 'error' ? 'Over budget' : status === 'warning' ? 'Near limit' : 'On track'} variant={status} />
                      )}
                    </HStack>
                    <ProgressBar
                      label={`${r.category} budget used`}
                      isLabelHidden
                      value={Math.min(r.percent, 100)}
                      variant={status ?? 'neutral'}
                    />
                    <HStack hAlign="between" vAlign="center">
                      <Text type="large" weight="semibold" hasTabularNumbers>
                        {formatMoney(r.spent)}
                      </Text>
                      <Text type="supporting" color="secondary" hasTabularNumbers>
                        of {formatMoney(r.adjustedLimit)}
                      </Text>
                    </HStack>
                    <Text type="supporting" color="secondary">
                      {r.adjustedLimit === 0
                        ? 'Set a limit to track this category.'
                        : r.remaining <= 0
                          ? `Over by ${formatMoney(-r.remaining)}. No limit left this month.`
                          : `${formatMoney(r.remaining)} left · safe to spend ${formatMoney(r.dailySafe ?? 0)}/day`}
                      {r.rollover > 0 ? ` · includes ${formatMoney(r.rollover)} rolled over` : ''}
                    </Text>
                  </VStack>
                </Card>
              );
            })}
          </Grid>
        </>
      )}
    </PageFrame>
  );
}
