import {HStack} from '@astryxdesign/core/Layout';
import {Selector} from '@astryxdesign/core/Selector';
import {DateRangeInput} from '@astryxdesign/core/DateRangeInput';
import type {DateRange, RangeKey} from '../lib/types';
import {RANGE_OPTIONS, asISO} from '../lib/types';

interface RangeFilterProps {
  range: DateRange;
  onChange: (range: DateRange) => void;
  /** Limit which presets show */
  options?: RangeKey[];
  size?: 'sm' | 'md';
}

export function RangeFilter({range, onChange, options, size = 'md'}: RangeFilterProps) {
  const opts = RANGE_OPTIONS.filter(o => !options || options.includes(o.value));
  return (
    <HStack gap={2} vAlign="center" wrap="wrap">
      <Selector
        label="Date range"
        isLabelHidden
        size={size}
        startIcon="calendar"
        value={range.key}
        options={opts}
        onChange={v => v && onChange({key: v as RangeKey, start: range.start, end: range.end})}
      />
      {range.key === 'custom' ? (
        <DateRangeInput
          label="Custom dates"
          isLabelHidden
          size={size}
          value={range.start && range.end ? {start: asISO(range.start), end: asISO(range.end)} : null}
          onChange={v => onChange({key: 'custom', start: v?.start, end: v?.end})}
        />
      ) : null}
    </HStack>
  );
}
