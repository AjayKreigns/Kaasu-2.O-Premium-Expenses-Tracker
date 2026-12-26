import type {ReactNode} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {Icon} from '@astryxdesign/core/Icon';
import type {IconType} from '@astryxdesign/core/Icon';
import {Badge} from '@astryxdesign/core/Badge';
import {Lift, useCountUp} from './Motion';

interface KpiCardProps {
  label: string;
  /** Plain text value. Use `amount` + `format` instead for a number that should count up. */
  value?: string;
  /** A number that counts up to its value when the card appears or the number changes */
  amount?: number;
  format?: (n: number) => string;
  icon: IconType;
  /** Optional context under the value */
  hint?: ReactNode;
  badge?: {label: string; variant: 'success' | 'error' | 'warning' | 'info' | 'neutral'};
  tone?: 'default' | 'success' | 'error';
}

/** Whole-number format for counts, so the count-up never shows a fraction. */
export const formatCount = (n: number) => String(Math.round(n));

export function KpiCard({label, value, amount, format, icon, hint, badge, tone = 'default'}: KpiCardProps) {
  const counted = useCountUp(amount ?? 0);
  const text = amount != null && format ? format(counted) : (value ?? '');
  return (
    <Lift>
      <Card height="100%">
        <VStack gap={3}>
          <HStack hAlign="between" vAlign="center">
            <HStack gap={2} vAlign="center">
              <Icon icon={icon} size="sm" color={tone === 'success' ? 'success' : tone === 'error' ? 'error' : 'secondary'} />
              <Text type="supporting" color="secondary">
                {label}
              </Text>
            </HStack>
            {badge ? <Badge label={badge.label} variant={badge.variant} /> : null}
          </HStack>
          <Text type="large" size="3xl" weight="bold" hasTabularNumbers textWrap="nowrap">
            {text}
          </Text>
          {hint ? (
            <Text type="supporting" color="secondary">
              {hint}
            </Text>
          ) : null}
        </VStack>
      </Card>
    </Lift>
  );
}
