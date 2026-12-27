import {beforeEach, afterEach, describe, expect, it, vi} from 'vitest';
import {EventKind, TimerKind} from './gen/dashboard/data_pb';
import {unassigned} from './model/timer';
import {ItemKind, emptyData} from './model/types';
import {decode, encode} from './storage/codec';
import {useStore} from './store';
import {
  assignTime,
  currentTimer,
  startTimer,
  stopTimer,
  toggleTimer,
  updateTimer,
} from './timer';
import {clearHistory, undoLast, useToasts} from './toast';
import {useUi} from './ui';

const data = () => useStore.getState().data;
const running = () => currentTimer(data().timers)!;
const clock = (time: string) => vi.setSystemTime(new Date(time));

let itemId: string;
beforeEach(() => {
  vi.useFakeTimers();
  clock('2026-12-28T10:02:30');
  vi.stubGlobal('window', {setTimeout: () => 0});
  useStore.getState().replaceAll(emptyData());
  useToasts.setState({toasts: []});
  useUi.setState({timerCard: false});
  clearHistory();
  const {addArea, addProject, addItems} = useStore.getState();
  const projectId = addProject(addArea('University'), 'OS');
  [itemId] = addItems(projectId, [
    {kind: ItemKind.ASSIGNMENT, title: 'Problem set 3', estimateHours: 4},
  ]);
});
afterEach(() => vi.useRealTimers());

describe('the timer', () => {
  it('is part of the saved data from the first click', () => {
    startTimer();
    const [timer] = decode(encode(data())).timers;
    expect(timer.startedAt).toBe(new Date().toISOString());
  });

  it('puts time not assigned yet in the calendar, to assign later', () => {
    toggleTimer();
    clock('2026-12-28T10:44:10');
    toggleTimer();
    expect(data().timers).toEqual([]);
    expect(data().events).toMatchObject([
      {date: '2026-12-28', start: '10:02', end: '10:44', title: ''},
    ]);
    const [e] = unassigned(data().events);
    assignTime(e, {itemId, kind: TimerKind.UNSPECIFIED});
    expect(data().events).toEqual([]);
    expect(data().allocations).toMatchObject([
      {itemId, date: '2026-12-28', start: '10:02', done: true},
    ]);
    expect(data().allocations[0].actualHours).toBeCloseTo(0.7);
    undoLast();
    expect(unassigned(data().events)).toHaveLength(1);
    expect(data().allocations).toEqual([]);
  });

  it('makes the session planned for the task that day the real one', () => {
    useStore.getState().addAllocation(itemId, '2026-12-28', 2, '11:00');
    startTimer();
    updateTimer(running().id, {itemId});
    clock('2026-12-28T11:32:30');
    stopTimer(running());
    expect(data().allocations).toMatchObject([
      {start: '10:02', plannedHours: 1.5, actualHours: 1.5, done: true},
    ]);
    // A second go that day is a session of its own.
    startTimer();
    updateTimer(running().id, {itemId});
    clock('2026-12-28T12:02:30');
    stopTimer(running());
    expect(data().allocations).toHaveLength(2);
  });

  it('records reserved time, an event or work', () => {
    const record = (kind: TimerKind, title?: string) => {
      startTimer();
      updateTimer(running().id, {kind, title});
      clock(new Date(Date.now() + 30 * 60_000).toISOString());
      stopTimer(running());
    };
    record(TimerKind.RESERVED, 'Commute');
    record(TimerKind.UNSPECIFIED, 'Dentist');
    record(TimerKind.WORK, 'Standup');
    expect(data().events).toMatchObject([
      {title: 'Commute', kind: EventKind.RESERVED},
      {title: 'Dentist', kind: EventKind.UNSPECIFIED},
    ]);
    expect(data().workLog).toMatchObject([
      {start: '11:02', end: '11:32', note: 'Standup'},
    ]);
    expect(unassigned(data().events)).toEqual([]);
  });

  it('keeps an event as it is when it gets a title', () => {
    startTimer();
    clock('2026-12-28T10:30:00');
    stopTimer(running());
    const [e] = data().events;
    useStore.getState().updateEvent(e.id, {notes: 'with Ola'});
    assignTime(data().events[0], {
      kind: TimerKind.UNSPECIFIED,
      title: 'Lunch',
    });
    expect(data().events).toMatchObject([
      {id: e.id, title: 'Lunch', notes: 'with Ola'},
    ]);
  });

  it('saves nothing under a minute, and undo brings the timer back', () => {
    toggleTimer();
    clock('2026-12-28T10:02:50');
    toggleTimer();
    expect(data().events).toEqual([]);
    expect(data().timers).toEqual([]);
    undoLast();
    expect(running()).toBeDefined();
  });

  it('asks when a forgotten one ended instead of stopping it now', () => {
    toggleTimer();
    clock('2026-12-29T09:00:00');
    toggleTimer();
    expect(running()).toBeDefined();
    expect(useUi.getState().timerCard).toBe(true);
    stopTimer(running(), new Date('2026-12-28T12:00:00'));
    expect(data().events).toMatchObject([{start: '10:02', end: '12:00'}]);
  });

  it('keeps time timed for a task deleted meanwhile', () => {
    startTimer();
    updateTimer(running().id, {itemId});
    useStore.getState().deleteItem(itemId);
    clock('2026-12-28T10:44:10');
    stopTimer(running());
    expect(unassigned(data().events)).toHaveLength(1);
  });
});
