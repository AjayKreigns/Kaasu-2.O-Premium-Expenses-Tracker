import type {DateRange} from './types';

/** 'YYYY-MM-DD' (or Date) -> Date at local midnight. `new Date('YYYY-MM-DD')` would parse as UTC. */
export function parseLocalDate(value: string | Date): Date {
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(value);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Date -> 'YYYY-MM-DD' in local time (toISOString() would convert to UTC). */
export function toLocalISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const todayISO = () => toLocalISO(new Date());

/** Current local time as HH:mm (24-hour). */
export const nowTime = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** 'HH:mm' -> '2:45 pm'. Anything that is not a time gives ''. */
export function formatTime(value?: string): string {
  const m = value ? /^(\d{1,2}):(\d{2})/.exec(value) : null;
  if (!m) return '';
  const h = Number(m[1]);
  if (h > 23 || Number(m[2]) > 59) return '';
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'am' : 'pm'}`;
}

/** Date with its time when there is one: '12/03/2026 · 2:45 pm'. */
export const formatDateTime = (date: string, time?: string) => {
  const t = formatTime(time);
  return t ? `${formatDate(date)} · ${t}` : formatDate(date);
};

export function formatDate(value: string | Date): string {
  const d = parseLocalDate(value);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function formatDateShort(value: string | Date): string {
  return parseLocalDate(value).toLocaleDateString('en-GB', {day: '2-digit', month: 'short'});
}

export const DAY_MS = 1000 * 3600 * 24;

export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

/** Inclusive start/end (local midnight) for a range, or null when it is unbounded. */
export function rangeBounds(range: DateRange, now = new Date()): {start: Date; end: Date} | null {
  if (range.key === 'all') return null;
  if (range.key === 'custom') {
    if (!range.start || !range.end) return null;
    const start = parseLocalDate(range.start);
    const end = parseLocalDate(range.end);
    end.setHours(23, 59, 59, 999);
    return {start, end};
  }
  if (range.key === 'current_month') {
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
    };
  }
  // "Last N days" = N calendar days including today
  const days = parseInt(range.key, 10);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - (days - 1));
  return {start, end: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)};
}

export function filterByRange<T extends {date: string}>(data: T[], range: DateRange): T[] {
  const bounds = rangeBounds(range);
  if (!bounds) return data;
  return data.filter(t => {
    const d = parseLocalDate(t.date);
    return d >= bounds.start && d <= bounds.end;
  });
}

export function rangeLabel(range: DateRange): string {
  switch (range.key) {
    case 'current_month':
      return 'This month';
    case 'all':
      return 'All time';
    case 'custom':
      return range.start && range.end ? `${formatDate(range.start)} - ${formatDate(range.end)}` : 'Custom range';
    default:
      return `Last ${range.key} days`;
  }
}
