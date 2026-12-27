/**
 * @fileoverview The session timer: starting and stopping it, and saying what
 * the time was for. Each is one undoable step.
 */

import {fmtDuration} from './format';
import {addDays, shortDate, todayISO} from './model/dates';
import {
  isForgotten,
  minutesRun,
  nameOf,
  plannedFor,
  stretches,
  stretchesOf,
  stretchHours,
  type Stretch,
  type TimeFor,
} from './model/timer';
import {showEnd} from './model/time';
import type {CalendarEvent, Timer} from './model/types';
import {EventKind, TimerKind} from './gen/dashboard/data_pb';
import {useStore} from './store';
import {withUndo} from './toast';
import {useUi} from './ui';

function s() {
  return useStore.getState();
}

/** The session being timed: the last one started. */
export function currentTimer(timers: Timer[]): Timer | undefined {
  return timers[timers.length - 1];
}

export function startTimer() {
  withUndo('Timer started', () => void s().addTimer(), {quiet: true});
}

export function updateTimer(id: string, patch: Partial<Omit<Timer, 'id'>>) {
  withUndo('Timer changed', () => s().updateTimer(id, patch), {quiet: true});
}

export function discardTimer(id: string) {
  withUndo('Timer discarded', () => s().deleteTimer(id));
}

/** Stops a timer and puts its time in the calendar, until now or `end`. */
export function stopTimer(timer: Timer, end = new Date()) {
  const spans = stretches(new Date(timer.startedAt), end);
  if (!spans.length) {
    withUndo('Under a minute: not saved', () => s().deleteTimer(timer.id));
    return;
  }
  const name = nameOf(timer, s().data.items);
  const [from, to] = [spans[0], spans[spans.length - 1]];
  const time = `${from.start} – ${showEnd(to.end)} (${fmtDuration(minutesRun(timer, end) / 60)})`;
  withUndo(name ? `${time} · ${name}` : `Saved ${time}`, () => {
    s().deleteTimer(timer.id);
    for (const span of spans) record(span, timer);
  });
}

/** The header button and `s`: starts, stops, or asks about a forgotten one. */
export function toggleTimer() {
  const timer = currentTimer(s().data.timers);
  if (!timer) startTimer();
  else if (isForgotten(timer, new Date())) useUi.getState().setTimerCard(true);
  else stopTimer(timer);
}

/** Says what a timed event was for: it becomes that. */
export function assignTime(e: CalendarEvent, to: TimeFor) {
  withUndo(
    `${describeDay(e.date)}, ${e.start} – ${showEnd(e.end)} · ${nameOf(to, s().data.items)}`,
    () => {
      if (to.itemId || to.kind === TimerKind.WORK) {
        s().deleteEvent(e.id);
        for (const span of stretchesOf(e)) record(span, to);
      } else s().updateEvent(e.id, {title: to.title, kind: eventKind(to)});
    },
  );
}

function eventKind(to: TimeFor): EventKind {
  return to.kind === TimerKind.RESERVED
    ? EventKind.RESERVED
    : EventKind.UNSPECIFIED;
}

/** Puts a stretch of time where it belongs, as time spent. */
function record(span: Stretch, to: TimeFor) {
  const {date, start, end} = span;
  const {allocations, items} = s().data;
  const item = items.find(i => i.id === to.itemId);
  if (item) {
    const hours = stretchHours(span);
    const id =
      plannedFor(allocations, item.id, date, start)?.id ??
      s().addAllocation(item.id, date, hours, start);
    s().updateAllocation(id, {
      start,
      plannedHours: hours,
      actualHours: hours,
      done: true,
    });
  } else if (to.kind === TimerKind.WORK) {
    const id = s().addWorkSpan(date, start, end);
    if (to.title) s().updateWorkSpan(id, {note: to.title});
  } else {
    s().addEvent({
      date,
      start,
      end,
      title: to.title ?? '',
      kind: eventKind(to),
      timed: true,
    });
  }
}

/** "Today", "Yesterday" or "14 Oct". */
export function describeDay(date: string): string {
  const today = todayISO();
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  return shortDate(date);
}
