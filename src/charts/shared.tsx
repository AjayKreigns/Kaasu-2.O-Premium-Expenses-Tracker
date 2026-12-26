import type {ReactNode} from 'react';
import {Card} from '@astryxdesign/core/Card';
import {HStack, VStack} from '@astryxdesign/core/Layout';
import {Text} from '@astryxdesign/core/Text';
import {formatMoney} from '../lib/format';

/** Astryx data colors, read from CSS variables so charts follow the active theme and light/dark mode. */
export const SERIES = [
  'var(--color-data-categorical-blue)',
  'var(--color-data-categorical-orange)',
  'var(--color-data-categorical-green)',
  'var(--color-data-categorical-purple)',
  'var(--color-data-categorical-pink)',
  'var(--color-data-categorical-teal)',
  'var(--color-data-categorical-red)',
  'var(--color-data-categorical-indigo)',
  'var(--color-data-categorical-cyan)',
  'var(--color-data-categorical-brown)',
];

export const INCOME_COLOR = 'var(--color-data-categorical-green)';
export const EXPENSE_COLOR = 'var(--color-data-categorical-red)';
export const GRID_COLOR = 'var(--color-border)';

export const AXIS_TICK = {fontSize: 12, fill: 'var(--color-text-secondary)'};

interface TooltipEntry {
  name?: string | number;
  value?: number | string;
  color?: string;
}

/** Recharts tooltip rendered with Astryx components */
export function ChartTooltip({
  active,
  payload,
  label,
  title,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: ReactNode;
  title?: (label: ReactNode) => ReactNode;
}) {
  if (!active || !payload?.length) return null;
  return (
    <Card elevation="med" padding={3}>
      <VStack gap={1.5}>
        <Text type="supporting" weight="semibold">
          {title ? title(label) : label}
        </Text>
        {payload.map(p => (
          <HStack key={String(p.name)} gap={2} vAlign="center" hAlign="between">
            <HStack gap={1.5} vAlign="center">
              <Text type="supporting" color="secondary">
                {p.name}
              </Text>
            </HStack>
            <Text type="supporting" weight="semibold" hasTabularNumbers>
              {formatMoney(Number(p.value))}
            </Text>
          </HStack>
        ))}
      </VStack>
    </Card>
  );
}

/** Badge variants whose hue matches the SERIES colors, so legends can sit next to the charts. */
export const SERIES_BADGE = ['blue', 'orange', 'green', 'purple', 'pink', 'teal', 'red', 'blue', 'cyan', 'orange'] as const;
