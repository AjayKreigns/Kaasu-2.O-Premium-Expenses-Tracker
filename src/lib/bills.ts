import type {Bill, BillRepeat} from './types';
import {daysBetween, parseLocalDate, toLocalISO} from './dates';

/** Next due date after `due`, month-end safe (Jan 31 + 1 month = Feb 28/29). */
export function advanceDue(due: string, repeat: BillRepeat): string {
  const d = parseLocalDate(due);
  if (repeat === 'weekly') d.setDate(d.getDate() + 7);
  else if (repeat === 'monthly' || repeat === 'yearly') {
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + (repeat === 'monthly' ? 1 : 12));
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return toLocalISO(d);
}

export type BillStatus = 'paid' | 'overdue' | 'today' | 'soon' | 'later';

export function billStatus(b: Bill, now = new Date()): {status: BillStatus; days: number} {
  if (b.isPaid) return {status: 'paid', days: 0};
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = daysBetween(today, parseLocalDate(b.due));
  if (days < 0) return {status: 'overdue', days};
  if (days === 0) return {status: 'today', days};
  if (days <= Math.max(b.remindDays, 3)) return {status: 'soon', days};
  return {status: 'later', days};
}

export function dueLabel(days: number): string {
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}
