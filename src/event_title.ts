import {isReserved} from './model/reserved';
import {isUnassigned} from './model/timer';
import type {CalendarEvent} from './model/types';

/** An event's title, or what to call it without one. */
export function eventTitle(e: CalendarEvent): string {
  if (e.title) return e.title;
  if (isReserved(e)) return 'Reserved';
  return isUnassigned(e) ? 'Timed session' : '(No title)';
}
