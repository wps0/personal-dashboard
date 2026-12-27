/**
 * The work log (SPEC 3.10): stretches of time actually worked, the planned
 * work they're compared with (reserved time labelled as work), and weekly
 * targets.
 */
import {addDays, MONDAY, startOfWeek} from './dates';
import {piecesByDay, pieceTimes} from './pieces';
import {isReserved} from './reserved';
import {endMinutes, fromMinutes, MIDNIGHT_END, toMinutes} from './time';
import type {CalendarEvent, ISODate, Settings, WorkSpan} from './types';

/** The label of reserved time that counts as planned work, unless set. */
export const DEFAULT_WORK_LABEL = 'Work';

/** Whether `s` logs hours alone, without a time of day. */
export function isHoursOnly(
  s: Pick<WorkSpan, 'hours'>,
): s is Pick<WorkSpan, 'hours'> & {hours: number} {
  return s.hours !== undefined;
}

/** Hours in a stretch of work, or the hours logged alone. */
export function spanHours(
  s: Pick<WorkSpan, 'start' | 'end' | 'hours'>,
): number {
  if (isHoursOnly(s)) return s.hours;
  return Math.max(0, endMinutes(s.end) - toMinutes(s.start)) / 60;
}

/** The entries logged on `date`: hours alone first, then stretches by start. */
export function spansOn(log: WorkSpan[], date: ISODate): WorkSpan[] {
  return log
    .filter(s => s.date === date)
    .sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * The next stretch to log on a day: the hour after its last one, or before
 * its first if the last ends at midnight. Null if neither fits.
 */
export function nextStretch(
  spans: Pick<WorkSpan, 'start' | 'end'>[],
): {start: string; end: string} | null {
  const last = spans.at(-1);
  if (!last) return null;
  const end = endMinutes(last.end);
  if (end < 24 * 60 - 15)
    return {start: last.end, end: fromMinutes(Math.min(end + 60, 24 * 60))};
  const first = toMinutes(spans[0].start);
  return first >= 60
    ? {start: fromMinutes(first - 60), end: spans[0].start}
    : null;
}

/** Whether `s` goes on from work that reached midnight the day before. */
function isAfterMidnight(log: WorkSpan[], s: WorkSpan): boolean {
  if (s.start !== '00:00') return false;
  const eve = addDays(s.date, -1);
  return log.some(o => o.date === eve && o.end === MIDNIGHT_END);
}

/** Hours logged from `from` to `to`, both included. */
export function loggedHours(
  log: WorkSpan[],
  from: ISODate,
  to: ISODate,
): number {
  return log
    .filter(s => s.date >= from && s.date <= to)
    .reduce((sum, s) => sum + spanHours(s), 0);
}

/** Hours logged in the week (seven days) starting on `start`. */
export function weekHours(log: WorkSpan[], start: ISODate): number {
  return loggedHours(log, start, addDays(start, 6));
}

/**
 * Where a week's own target is kept: under the Monday in the week starting
 * on `start`. Weeks used to start on Monday, so targets set then still
 * belong to the same week whatever day weeks start on now.
 */
export function targetKey(start: ISODate): ISODate {
  return startOfWeek(addDays(start, 6), MONDAY);
}

/** The week's target in hours: its own, if set, else the default; 0 for none. */
export function weekTarget(
  settings: Pick<Settings, 'workTarget' | 'weekWorkTargets'>,
  start: ISODate,
): number {
  return settings.weekWorkTargets[targetKey(start)] ?? settings.workTarget;
}

/**
 * What's left of a week's target: `remaining`, the hours not logged yet, and
 * of those `unplanned`, the ones no planned work (not logged yet) covers.
 */
export function weekLeft(
  target: number,
  logged: number,
  planned: number,
): {remaining: number; unplanned: number} {
  const remaining = Math.max(0, target - logged);
  return {remaining, unplanned: Math.max(0, remaining - planned)};
}

/**
 * The planned work on `date`: its reserved events named with the work label
 * (ignoring case), earliest first. Of one past midnight, the part on `date`.
 */
export function plannedWork(
  events: CalendarEvent[],
  date: ISODate,
  label: string,
): {start: string; end: string}[] {
  const want = (label.trim() || DEFAULT_WORK_LABEL).toLowerCase();
  return (piecesByDay(events.filter(isReserved), [date]).get(date) ?? [])
    .filter(p => p.event.title.trim().toLowerCase() === want)
    .map(pieceTimes)
    .map(({start, end}) => ({start, end}))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * The planned work on `date` that's still to log: once a day has anything
 * logged, its log replaces its plan. Work going on from the night before
 * replaces only the plan for that night, not the rest of the day's.
 */
export function plannedLeft(
  log: WorkSpan[],
  events: CalendarEvent[],
  date: ISODate,
  label: string,
): {start: string; end: string}[] {
  const logged = log.filter(s => s.date === date);
  if (logged.some(s => !isAfterMidnight(log, s))) return [];
  const planned = plannedWork(events, date, label);
  return logged.length ? planned.filter(p => p.start !== '00:00') : planned;
}

/** Hours of planned work still to log in the week starting on `start`. */
export function weekPlannedHours(
  log: WorkSpan[],
  events: CalendarEvent[],
  start: ISODate,
  label: string,
): number {
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    for (const p of plannedLeft(log, events, addDays(start, i), label))
      sum += spanHours(p);
  }
  return sum;
}
