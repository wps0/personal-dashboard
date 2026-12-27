/**
 * @fileoverview Where a timed event is on the calendar. It may end after
 * midnight: an end before the start is on the next day. Such an event is
 * drawn in two pieces, one on each day; moving or resizing either changes
 * the one event.
 */

import {addDays, daysBetween} from './dates';
import {eventsByDay} from './recurrence';
import {
  endMinutes,
  endsNextDay,
  fromMinutes,
  MIDNIGHT_END,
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
 * How far each edge of a piece can be dragged, in minutes of its day. On an
 * event past midnight, the edges at midnight move too: the evening's bottom
 * up (it ends that evening then), the morning's top down (it starts that
 * morning). Its outer edges keep it under a day long.
 */
export function edgeLimits(piece: EventPiece): {
  start: [number, number];
  end: [number, number];
} {
  const start = toMinutes(piece.event.start);
  const end = endMinutes(piece.event.end);
  if (!piece.wraps) return {start: [0, end - 15], end: [start + 15, DAY_MIN]};
  if (!piece.tail)
    return {
      start: [end + 15, Math.min(DAY_MIN, DAY_MIN - 15 + end)],
      end: [start + 15, DAY_MIN],
    };
  return {start: [0, end - 15], end: [0, start - 15]};
}

/**
 * The event of `piece` with the piece's `edge` dragged to minute `to` of the
 * piece's day (within edgeLimits). Dragged off midnight, the edge between an
 * event's two pieces ends it, or starts it, on that piece's day; the
 * evening's top dragged down to midnight starts it the next day.
 */
export function resizedPiece(
  piece: EventPiece,
  edge: 'start' | 'end',
  to: number,
): EventTimes {
  const [lo, hi] = edgeLimits(piece)[edge];
  const at = Math.max(lo, Math.min(hi, to));
  const {date, start, end} = piece.event;
  const next = addDays(date, 1);
  const time = (m: number) => (m === DAY_MIN ? MIDNIGHT_END : fromMinutes(m));
  if (!piece.wraps)
    return edge === 'start'
      ? {date, start: fromMinutes(at), end}
      : {date, start, end: time(at)};
  if (!piece.tail) {
    if (edge === 'end')
      // Up from midnight: it ends that evening.
      return at === DAY_MIN ? {date, start, end} : {date, start, end: time(at)};
    // Down to midnight: it starts the next day, at 00:00.
    return at === DAY_MIN
      ? {date: next, start: '00:00', end}
      : {date, start: fromMinutes(at), end};
  }
  if (edge === 'start')
    // Down from midnight: it starts that morning.
    return at === 0
      ? {date, start, end}
      : {date: next, start: fromMinutes(at), end};
  // Up to midnight: it ends the evening before, at 00:00.
  return at === 0
    ? {date, start, end: MIDNIGHT_END}
    : {date, start, end: fromMinutes(at)};
}
