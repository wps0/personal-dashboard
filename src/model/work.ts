/**
 * The work log (SPEC 3.10): stretches of time actually worked, the planned
 * work they're compared with (reserved time labelled as work), and weekly
 * targets.
 */
import {addDays, MONDAY, startOfWeek} from './dates';
import {datesOf, eventLength, piecesByDay} from './pieces';
import {isReserved} from './reserved';
import {endsNextDay, fromMinutes, moveStartOvernight, toMinutes} from './time';
import type {CalendarEvent, ISODate, Settings, WorkSpan} from './types';

const DAY_MIN = 24 * 60;

/** The label of reserved time that counts as planned work, unless set. */
export const DEFAULT_WORK_LABEL = 'Work';

/** Whether `s` logs hours alone, without a time of day. */
export function isHoursOnly(
  s: Pick<WorkSpan, 'hours'>,
): s is Pick<WorkSpan, 'hours'> & {hours: number} {
  return s.hours !== undefined;
}

/** Hours in a stretch of work (one past midnight counts whole), or the hours logged alone. */
export function spanHours(
  s: Pick<WorkSpan, 'start' | 'end' | 'hours'>,
): number {
  if (isHoursOnly(s)) return s.hours;
  return eventLength(s) / 60;
}

/** The entries logged on `date`: hours alone first, then stretches by start. */
export function spansOn(log: WorkSpan[], date: ISODate): WorkSpan[] {
  return log
    .filter(s => s.date === date)
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** The stretches drawn on `date`: its own, and one from the day before that ends on it. */
export function stretchesOn(log: WorkSpan[], date: ISODate): WorkSpan[] {
  const eve = addDays(date, -1);
  return log.filter(
    s =>
      !isHoursOnly(s) &&
      (s.date === date || (s.date === eve && datesOf(s).includes(date))),
  );
}

/**
 * A stretch with another start: it keeps its end, also one past midnight, but
 * a start at or after an end on the same day puts the end an hour later.
 */
export function withStart(
  s: Pick<WorkSpan, 'start' | 'end'>,
  start: string,
): {start: string; end: string} {
  const moved = {start, end: s.end};
  const keeps =
    eventLength(moved) > 0 && (endsNextDay(s) || !endsNextDay(moved));
  return keeps ? moved : hourFrom(start);
}

/** The stretch of an hour from `start`. */
function hourFrom(start: string): {start: string; end: string} {
  return moveStartOvernight({start: '09:00', end: '10:00'}, start);
}

/**
 * The next stretch to log on a day: the hour after its last one, or before
 * its first if that ends at midnight or later. Null if neither fits.
 */
export function nextStretch(
  spans: Pick<WorkSpan, 'start' | 'end'>[],
): {start: string; end: string} | null {
  const last = spans.at(-1);
  if (!last) return null;
  if (!endsNextDay(last) && toMinutes(last.end) < DAY_MIN - 15)
    return hourFrom(last.end);
  const first = toMinutes(spans[0].start);
  return first >= 60
    ? {start: fromMinutes(first - 60), end: spans[0].start}
    : null;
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
 * (ignoring case), earliest first. One past midnight is on the day it starts.
 */
export function plannedWork(
  events: CalendarEvent[],
  date: ISODate,
  label: string,
): {start: string; end: string}[] {
  const want = (label.trim() || DEFAULT_WORK_LABEL).toLowerCase();
  return (piecesByDay(events.filter(isReserved), [date]).get(date) ?? [])
    .filter(s => !s.tail && s.event.title.trim().toLowerCase() === want)
    .map(s => ({start: s.event.start, end: s.event.end}))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * Hours of planned work in the week starting on `start` on the days nothing
 * is logged yet: once a day has a stretch logged, its log replaces its plan.
 */
export function weekPlannedHours(
  log: WorkSpan[],
  events: CalendarEvent[],
  start: ISODate,
  label: string,
): number {
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    if (log.some(s => s.date === date)) continue;
    for (const p of plannedWork(events, date, label)) sum += spanHours(p);
  }
  return sum;
}
