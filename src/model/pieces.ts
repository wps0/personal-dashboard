/**
 * @fileoverview Where a timed event is on the calendar. It may end after
 * midnight: an end before the start is on the next day. Such an event is
 * drawn in two pieces, one on each day; moving or resizing either changes
 * the one event.
 */

import {DRAG_OVERNIGHT_MAX_H} from '../config';
import {addDays, daysBetween} from './dates';
import {eventsByDay} from './recurrence';
import {
  endMinutes,
  endsNextDay,
  fromMinutes,
  MIDNIGHT_END,
  slotRange,
  toMinutes,
} from './time';
import type {CalendarEvent, ISODate} from './types';

const DAY_MIN = 24 * 60;

/** An event's day and times, as stored. */
export type EventTimes = Pick<CalendarEvent, 'date' | 'start' | 'end'>;

/** A part of one day, in minutes. */
export interface DayPiece {
  date: ISODate;
  start: number;
  end: number;
  /** It's from times past midnight: the end of their day or the start of the next. */
  wraps: boolean;
  /** The part after midnight, on the day after the event's. */
  tail: boolean;
}

/** An event's piece on one day. */
export interface EventPiece extends DayPiece {
  /** The event as shown (see model/recurrence): its occurrence's key. */
  key: string;
  event: CalendarEvent;
  /** Its other piece is on a shown day too. */
  both: boolean;
}

/** The pieces drawn for these times: one, or two for an end after midnight. */
export function piecesOf(times: EventTimes): DayPiece[] {
  const {date} = times;
  const start = toMinutes(times.start);
  const end = endMinutes(times.end);
  const wraps = endsNextDay(times);
  if (!wraps) return [{date, start, end, wraps, tail: false}];
  const evening = {date, start, end: DAY_MIN, wraps, tail: false};
  if (end === 0) return [evening];
  return [evening, {date: addDays(date, 1), start: 0, end, wraps, tail: true}];
}

/** These times cut at midnight: one range, or one on each of two days. */
export function splitAtMidnight(times: EventTimes): EventTimes[] {
  return piecesOf(times).map(pieceTimes);
}

/** A piece's own times, within its day. */
export function pieceTimes({date, start, end}: DayPiece): EventTimes {
  return {
    date,
    start: fromMinutes(start),
    end: end === DAY_MIN ? MIDNIGHT_END : fromMinutes(end),
  };
}

/** The days an event is drawn on. */
export function datesOf(event: CalendarEvent): ISODate[] {
  return event.allDay ? [event.date] : piecesOf(event).map(p => p.date);
}

/** The pieces of timed events drawn on each of `days` (consecutive). */
export function piecesByDay(
  events: CalendarEvent[],
  days: ISODate[],
): Map<ISODate, EventPiece[]> {
  const m = new Map<ISODate, EventPiece[]>(days.map(d => [d, []]));
  if (!days.length) return m;
  // The day before too: its events past midnight end on the first day.
  const shown = eventsByDay(
    events.filter(e => !e.allDay),
    [addDays(days[0], -1), ...days],
  );
  for (const list of shown.values())
    for (const event of list) {
      const pieces = piecesOf(event).filter(p => m.has(p.date));
      const both = pieces.length > 1;
      for (const p of pieces)
        m.get(p.date)!.push({...p, key: event.id, event, both});
    }
  return m;
}

/** An event's length in minutes; one past midnight ends the next day. */
export function eventLength(event: Pick<EventTimes, 'start' | 'end'>): number {
  const start = toMinutes(event.start);
  const end = endMinutes(event.end);
  return end < start ? end + DAY_MIN - start : end - start;
}

/**
 * Times that start `start` minutes from the beginning of `date` (a day or
 * more after it, or before it, moves the date) and last `length`: an end
 * past midnight is stored before the start, on the next day.
 */
export function timesFrom(
  date: ISODate,
  start: number,
  length: number,
): EventTimes {
  const days = Math.floor(start / DAY_MIN);
  const from = start - days * DAY_MIN;
  // A whole day only fits from midnight to midnight.
  const to = from + Math.min(length, from ? DAY_MIN - 15 : DAY_MIN);
  return {
    date: addDays(date, days),
    start: fromMinutes(from),
    end:
      to < DAY_MIN
        ? fromMinutes(to)
        : to === DAY_MIN
          ? MIDNIGHT_END
          : fromMinutes(to - DAY_MIN),
  };
}

/**
 * The event of `piece` moved so that this piece starts at minute `to` of
 * `date`: the whole event moves by as much (the part after midnight takes
 * the evening along), keeping its length. It may run past midnight now, or
 * no longer.
 */
export function movedPiece(
  piece: EventPiece,
  date: ISODate,
  to: number,
): EventTimes {
  const moved = daysBetween(piece.date, date) * DAY_MIN + to - piece.start;
  return timesFrom(
    piece.event.date,
    toMinutes(piece.event.start) + moved,
    eventLength(piece.event),
  );
}

/**
 * The event of `piece` with that piece's edge dragged to minute `at` of
 * `date`, at least 15 minutes and under a day long. In a column the edge
 * can't reach, the pointer has strayed: the time counts on the piece's own day.
 */
export function resizedTimes(
  piece: EventPiece,
  edge: 'start' | 'end',
  date: ISODate,
  at: number,
): EventTimes {
  const {event} = piece;
  // All in minutes from the beginning of the event's day.
  const start = toMinutes(event.start);
  const end = start + eventLength(event);
  const minuteOn = (day: ISODate) =>
    daysBetween(event.date, day) * DAY_MIN + at;
  const reach = (from: number, to: number) => {
    const there = minuteOn(date);
    return there >= from && there <= to ? there : minuteOn(piece.date);
  };
  // A whole day only fits from midnight to midnight.
  const longest = DAY_MIN - 15;
  if (edge === 'end') {
    const latest = start ? start + longest : DAY_MIN;
    const to = Math.max(start + 15, Math.min(latest, reach(0, latest)));
    return timesFrom(event.date, start, to - start);
  }
  const earliest = end === DAY_MIN ? 0 : end - longest;
  const endOfDay = Math.ceil(end / DAY_MIN) * DAY_MIN;
  const from = Math.max(
    earliest,
    Math.min(end - 15, reach(earliest, endOfDay)),
  );
  return timesFrom(event.date, from, end - from);
}

/**
 * The event made by dragging over the hours, from minute `a` of `date` to
 * minute `b` of `to`: whole quarter hours. Into the next day or the day before,
 * it's an event past midnight; further than DRAG_OVERNIGHT_MAX_H, the pointer has
 * strayed, and `b` is a time on `date`.
 */
export function selectedTimes(
  date: ISODate,
  a: number,
  to: ISODate,
  b: number,
): EventTimes {
  const at = daysBetween(date, to) * DAY_MIN + b;
  const strayed = to !== date && Math.abs(at - a) > DRAG_OVERNIGHT_MAX_H * 60;
  const [lo, hi] = slotRange(a, strayed ? b : at);
  return timesFrom(date, lo, hi - lo);
}
