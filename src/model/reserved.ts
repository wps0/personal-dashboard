/**
 * @fileoverview Reserved time (sleep, work): reserved events, drawn hatched
 * on the calendar. Like events, they take capacity.
 */

import * as pb from '../gen/dashboard/data_pb';
import type {CalendarEvent} from './types';

export function isReserved(e: CalendarEvent): boolean {
  return e.kind === pb.EventKind.RESERVED;
}
