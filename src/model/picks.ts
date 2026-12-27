/**
 * @fileoverview Picks: a task's hours planned for a week, before they have a
 * day. A pick is a session dated the last day of its week and marked
 * `forWeek`, so it counts in its week, is missed once the week is over, and a
 * version of the app that doesn't know the mark shows it on the Sunday.
 */

import {MONDAY, addDays, dayName, shortDate, startOfWeek} from './dates';
import type {Allocation, ISODate} from './types';

/** Whether a session still has no day. An older version may have given it one. */
export function isPick(a: Allocation): boolean {
  return (
    !!a.forWeek && !a.done && !a.start && a.date === lastDay(weekOf(a.date))
  );
}

/** The Monday of the week `date` is in. */
export function weekOf(date: ISODate): ISODate {
  return startOfWeek(date, MONDAY);
}

/** The last day of the week starting on `monday`: the date its picks have. */
export function lastDay(monday: ISODate): ISODate {
  return addDays(monday, 6);
}

/** What's picked for the week starting on `monday`, in the order picked. */
export function picksFor(
  allocations: readonly Allocation[],
  monday: ISODate,
): Allocation[] {
  return allocations.filter(a => a.date === lastDay(monday) && isPick(a));
}

const withoutPicks = new WeakMap<Allocation[], Allocation[]>();

/**
 * The sessions that have a day. The same list for the same sessions, so it
 * can be used in a store selector.
 */
export function onDays(allocations: Allocation[]): Allocation[] {
  let list = withoutPicks.get(allocations);
  if (!list) {
    list = allocations.some(isPick)
      ? allocations.filter(a => !isPick(a))
      : allocations;
    withoutPicks.set(allocations, list);
  }
  return list;
}

/** "Thu 12 Nov", or "Week of 9 Nov" for a pick. */
export function sessionDay(a: Allocation): string {
  return isPick(a)
    ? `Week of ${shortDate(weekOf(a.date))}`
    : `${dayName(a.date)} ${shortDate(a.date)}`;
}
