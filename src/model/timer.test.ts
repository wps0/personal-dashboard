import {create} from '@bufbuild/protobuf';
import {describe, expect, it} from 'vitest';
import {AllocationSchema, TimerSchema} from '../gen/dashboard/data_pb';
import {
  isForgotten,
  lastAt,
  minutesRun,
  nextAt,
  plannedFor,
  stretches,
  stretchesOf,
} from './timer';

const at = (s: string) => new Date(s); // no zone: local time
const timer = (s: string) =>
  create(TimerSchema, {id: 't', startedAt: at(s).toISOString()});

describe('stretches', () => {
  it('is the time by the clock, in whole minutes', () => {
    expect(
      stretches(at('2026-12-28T10:02:50'), at('2026-12-28T10:44:10')),
    ).toEqual([{date: '2026-12-28', start: '10:02', end: '10:44'}]);
  });

  it('is empty under a minute', () => {
    expect(
      stretches(at('2026-12-28T10:02:05'), at('2026-12-28T10:02:55')),
    ).toEqual([]);
  });

  it('is split at midnight', () => {
    expect(
      stretches(at('2026-12-31T23:10:00'), at('2027-01-01T01:05:00')),
    ).toEqual([
      {date: '2026-12-31', start: '23:10', end: '23:59'},
      {date: '2027-01-01', start: '00:00', end: '01:05'},
    ]);
  });

  it('leaves no empty day when it ends at midnight', () => {
    expect(
      stretches(at('2026-12-28T23:10:00'), at('2026-12-29T00:00:20')),
    ).toEqual([{date: '2026-12-28', start: '23:10', end: '23:59'}]);
  });

  it('splits an event that ends the next day', () => {
    expect(
      stretchesOf({date: '2026-12-28', start: '23:00', end: '01:00'}),
    ).toEqual([
      {date: '2026-12-28', start: '23:00', end: '23:59'},
      {date: '2026-12-29', start: '00:00', end: '01:00'},
    ]);
  });
});

describe('minutesRun', () => {
  it('counts minutes as the clock shows them', () => {
    const t = timer('2026-12-28T10:02:50');
    expect(minutesRun(t, at('2026-12-28T10:03:05'))).toBe(1);
    // Another device's clock may be behind.
    expect(minutesRun(t, at('2026-12-28T09:59:00'))).toBe(0);
  });

  it('calls a timer forgotten after 12 hours', () => {
    const t = timer('2026-12-28T10:00:00');
    expect(isForgotten(t, at('2026-12-28T22:00:00'))).toBe(false);
    expect(isForgotten(t, at('2026-12-28T22:01:00'))).toBe(true);
  });
});

describe('typed times', () => {
  it('takes a start as the last time the clock showed it', () => {
    const now = at('2026-12-28T00:20:00');
    expect(lastAt('00:10', now)).toEqual(at('2026-12-28T00:10:00'));
    expect(lastAt('00:20', now)).toEqual(now);
    expect(lastAt('23:50', now)).toEqual(at('2026-12-27T23:50:00'));
  });

  it('takes an end as the next time after the start', () => {
    const from = at('2026-12-27T23:50:30');
    expect(nextAt('23:55', from)).toEqual(at('2026-12-27T23:55:00'));
    expect(nextAt('00:10', from)).toEqual(at('2026-12-28T00:10:00'));
  });
});

describe('plannedFor', () => {
  const session = (id: string, over: object = {}) =>
    create(AllocationSchema, {
      id,
      itemId: 'x',
      date: '2026-12-28',
      plannedHours: 1,
      ...over,
    });

  it('is the open session of that task and day closest to the start', () => {
    const all = [
      session('untimed'),
      session('morning', {start: '09:00'}),
      session('evening', {start: '18:00'}),
      session('done', {start: '16:00', done: true}),
      session('other task', {start: '16:00', itemId: 'y'}),
      session('other day', {start: '16:00', date: '2026-12-29'}),
    ];
    expect(plannedFor(all, 'x', '2026-12-28', '16:00')?.id).toBe('evening');
    expect(plannedFor(all, 'x', '2026-12-28', '09:30')?.id).toBe('morning');
  });

  it('is one without a time if none has one, and never a pick', () => {
    const pick = session('pick', {forWeek: true});
    expect(plannedFor([pick], 'x', '2026-12-28', '16:00')).toBeUndefined();
    expect(
      plannedFor([pick, session('a')], 'x', '2026-12-28', '16:00')?.id,
    ).toBe('a');
  });
});
