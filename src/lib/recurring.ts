import type {Transaction} from './types';
import {parseLocalDate, toLocalISO} from './dates';

/**
 * Work out which recurring entries are due. Pure function: returns the copies to add and the
 * anchors whose `lastRecurringDate` moved. Generated copies are one-time entries, only the
 * anchor keeps `recurring`.
 */
export function computeRecurring(expenses: Transaction[], now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const toAdd: Transaction[] = [];
  const anchors: Transaction[] = [];

  for (const e of expenses.filter(x => x.recurring && x.recurring !== 'none')) {
    let lastDate = parseLocalDate(e.lastRecurringDate || e.date);
    const anchorDay = parseLocalDate(e.date).getDate();
    let last = e.lastRecurringDate;
    let guard = 0; // safety net against runaway loops on corrupt data

    while (guard++ < 3660) {
      const next = new Date(lastDate);
      if (e.recurring === 'daily') next.setDate(next.getDate() + 1);
      else if (e.recurring === 'weekly') next.setDate(next.getDate() + 7);
      else if (e.recurring === 'monthly') {
        // Go via the 1st so Jan 31 + 1 month = Feb 28/29, not Mar 3
        next.setDate(1);
        next.setMonth(next.getMonth() + 1);
        const daysInMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(anchorDay, daysInMonth));
      } else break;

      if (next > today) break;

      const {id: _id, lastRecurringDate: _l, receipt: _r, ...rest} = e;
      void _id;
      void _l;
      void _r;
      toAdd.push({...rest, date: toLocalISO(next), recurring: 'none'});
      last = toLocalISO(next);
      lastDate = next;
    }

    if (last && last !== e.lastRecurringDate) anchors.push({...e, lastRecurringDate: last});
  }
  return {toAdd, anchors};
}
