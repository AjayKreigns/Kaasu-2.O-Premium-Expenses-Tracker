import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {formatCompact} from '../lib/format';
import type {CategorySlice, MonthPoint, TrendPoint} from '../lib/stats';
import {AXIS_TICK, ChartTooltip, EXPENSE_COLOR, GRID_COLOR, INCOME_COLOR, SERIES} from './shared';
import {prefersReducedMotion} from '../components/Motion';

/** Charts draw themselves in; skipped when the OS asks for reduced motion. */
const DRAW_IN = {
  isAnimationActive: !prefersReducedMotion(),
  animationBegin: 150,
  animationDuration: 1000,
  animationEasing: 'ease-out',
} as const;

const MARGIN = {top: 8, right: 8, left: 0, bottom: 0};

function tickInterval(points: number) {
  return Math.max(1, Math.ceil(points / 7)) - 1;
}

interface SeriesChartProps {
  data: TrendPoint[];
  height?: number;
}

/** Single-series area: daily spending (or any one metric). */
function SingleArea({data, height, dataKey, name, color, gradientId}: SeriesChartProps & {dataKey: keyof TrendPoint; name: string; color: string; gradientId: string}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={MARGIN}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={color} stopOpacity={0.35} />
            <stop offset="95%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={GRID_COLOR} />
        <XAxis padding={{left: 8, right: 16}} dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} interval={tickInterval(data.length)} minTickGap={24} />
        <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={56} tickFormatter={formatCompact} />
        <Tooltip content={<ChartTooltip />} cursor={{stroke: GRID_COLOR}} />
        <Area type="monotone" dataKey={dataKey} name={name} stroke={color} strokeWidth={2} fill={`url(#${gradientId})`} {...DRAW_IN} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Daily spending */
export function SpendingChart({data, height = 280}: SeriesChartProps) {
  return <SingleArea data={data} height={height} dataKey="expense" name="Spent" color={EXPENSE_COLOR} gradientId="kaasu-spend" />;
}

/** Running savings (income minus expense) across the range */
export function SavingsChart({data, height = 280}: SeriesChartProps) {
  return <SingleArea data={data} height={height} dataKey="cumulative" name="Net savings" color={INCOME_COLOR} gradientId="kaasu-savings" />;
}

/** Spending split as a donut. The legend is an Astryx list next to it. */
export function CategoryDonut({data, height = 240, colorOf}: {data: CategorySlice[]; height?: number; colorOf?: (name: string, index: number) => number}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Tooltip content={<ChartTooltip />} />
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius="62%"
          outerRadius="92%"
          paddingAngle={2}
          stroke="var(--color-background-card)"
          strokeWidth={2}
          {...DRAW_IN}>
          {data.map((slice, i) => (
            <Cell key={slice.name} fill={SERIES[(colorOf ? colorOf(slice.name, i) : i) % SERIES.length]} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  );
}

/** Income vs expense per month. */
export function MonthlyBars({data, height = 280}: {data: MonthPoint[]; height?: number}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={MARGIN} barGap={4}>
        <CartesianGrid vertical={false} stroke={GRID_COLOR} />
        <XAxis padding={{left: 8, right: 16}} dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} />
        <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={56} tickFormatter={formatCompact} />
        <Tooltip content={<ChartTooltip />} cursor={{fill: 'var(--color-background-muted)'}} />
        <Bar dataKey="income" name="Income" fill={INCOME_COLOR} radius={[6, 6, 0, 0]} maxBarSize={32} {...DRAW_IN} />
        <Bar dataKey="expense" name="Expense" fill={EXPENSE_COLOR} radius={[6, 6, 0, 0]} maxBarSize={32} {...DRAW_IN} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Daily spending as bars (reads better than an area when most days are empty). */
export function DailyBars({data, height = 240}: SeriesChartProps) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={MARGIN}>
        <CartesianGrid vertical={false} stroke={GRID_COLOR} />
        <XAxis padding={{left: 8, right: 16}} dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} interval={tickInterval(data.length)} minTickGap={24} />
        <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={56} tickFormatter={formatCompact} />
        <Tooltip content={<ChartTooltip />} cursor={{fill: 'var(--color-background-muted)'}} />
        <Bar dataKey="expense" name="Spent" fill={EXPENSE_COLOR} radius={[4, 4, 0, 0]} maxBarSize={24} {...DRAW_IN} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Colour key for charts, built from Astryx badges so it follows the theme. */
export {INCOME_COLOR, EXPENSE_COLOR};

/** Total balance across all accounts at each month end. */
export function NetWorthChart({data, height = 240}: {data: {label: string; value: number}[]; height?: number}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={MARGIN}>
        <defs>
          <linearGradient id="kaasu-networth" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={SERIES[0]} stopOpacity={0.35} />
            <stop offset="95%" stopColor={SERIES[0]} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={GRID_COLOR} />
        <XAxis padding={{left: 8, right: 16}} dataKey="label" tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={24} />
        <YAxis tick={AXIS_TICK} axisLine={false} tickLine={false} width={56} tickFormatter={formatCompact} domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} />
        <Tooltip content={<ChartTooltip />} cursor={{stroke: GRID_COLOR}} />
        <Area type="monotone" dataKey="value" name="Net worth" stroke={SERIES[0]} strokeWidth={2} fill="url(#kaasu-networth)" {...DRAW_IN} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
