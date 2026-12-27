/** @fileoverview Timed sessions: how long they've run, and the time they took. */

import {TIMER_FORGOTTEN_HOURS} from '../config';
import {addDays, formatClock, toISODate} from './dates';
import {isReserved} from './reserved';
import {endMinutes, endsNextDay, MIDNIGHT_END, toMinutes} from './time';
import {TimerKind} from '../gen/dashboard/data_pb';
import type {Allocation, CalendarEvent, ISODate, Item, Timer} from './types';

/** What time is for: a task, or by its kind an event, reserved time or work. */
export type TimeFor = Pick<Timer, 'itemId' | 'kind' | 'title'>;

/** What time is for, in words; undefined if that isn't known yet. */
export function nameOf(to: TimeFor, items: Item[]): string | undefined {
  const item = items.find(i => i.id === to.itemId);
  if (item) return item.title;
  if (to.title) return to.title;
  switch (to.kind) {
    case TimerKind.RESERVED:
      return 'Reserved';
    case TimerKind.WORK:
      return 'Work';
    default:
      return undefined;
  }
}

/** A stretch of time within one day. */
export interface Stretch {
  date: ISODate;
  start: string;
  end: string;
}

export function stretchHours(s: Pick<Stretch, 'start' | 'end'>): number {
  return (endMinutes(s.end) - toMinutes(s.start)) / 60;
}

/** Whole minutes since the timer started, as the clock shows them. */
export function minutesRun(timer: Timer, now: Date): number {
  const minute = (ms: number) => Math.floor(ms / 60_000);
  return Math.max(
    0,
    minute(now.getTime()) - minute(Date.parse(timer.startedAt)),
  );
}

export function isForgotten(timer: Timer, now: Date): boolean {
  return minutesRun(timer, now) > TIMER_FORGOTTEN_HOURS * 60;
}

/**
 * The time from `from` to `to` by day, since a session ends at midnight; empty
 * if that's under a minute.
 */
export function stretches(from: Date, to: Date): Stretch[] {
  const out: Stretch[] = [];
  let start = from;
  while (toISODate(start) < toISODate(to)) {
    out.push({
      date: toISODate(start),
      start: formatClock(start),
      end: MIDNIGHT_END,
    });
    start = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + 1,
    );
  }
  out.push({
    date: toISODate(start),
    start: formatClock(start),
    end: formatClock(to),
  });
  return out.filter(s => stretchHours(s) > 0);
}

/** An event's time by day, likewise. */
export function stretchesOf({date, start, end}: Stretch): Stretch[] {
  if (!endsNextDay({start, end})) return [{date, start, end}];
  return [
    {date, start, end: MIDNIGHT_END},
    {date: addDays(date, 1), start: '00:00', end},
  ].filter(s => stretchHours(s) > 0);
}

/** The last time before `now` (or then) that the clock showed `time`. */
export function lastAt(time: string, now: Date): Date {
  const at = atTime(now, time);
  if (at > now) at.setDate(at.getDate() - 1);
  return at;
}

/** The first time after `from` that the clock shows `time`. */
export function nextAt(time: string, from: Date): Date {
  const at = atTime(from, time);
  if (at <= from) at.setDate(at.getDate() + 1);
  return at;
}

function atTime(day: Date, time: string): Date {
  const at = new Date(day);
  at.setHours(0, toMinutes(time), 0, 0);
  return at;
}

/**
 * The session planned for a task that time spent on it that day makes real:
 * the open one closest to `start`, or else one without a time.
 */
export function plannedFor(
  allocations: Allocation[],
  itemId: string,
  date: ISODate,
  start: string,
): Allocation | undefined {
  const distance = (a: Allocation) =>
    a.start ? Math.abs(toMinutes(a.start) - toMinutes(start)) : Infinity;
  return allocations
    .filter(a => a.itemId === itemId && a.date === date)
    .filter(a => !a.done && !a.forWeek)
    .sort((a, b) => distance(a) - distance(b) || 0)[0];
}

/** Timed, and not said yet what it was for. */
export function isUnassigned(e: CalendarEvent): boolean {
  return !!e.timed && !e.title && !e.allDay && !e.recurrence && !isReserved(e);
}

/** The ones not assigned yet, the latest first. */
export function unassigned(events: CalendarEvent[]): CalendarEvent[] {
  return events
    .filter(isUnassigned)
    .sort((a, b) => (a.date + a.start < b.date + b.start ? 1 : -1));
}
