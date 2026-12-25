import {create} from '@bufbuild/protobuf';
import {describe, expect, it} from 'vitest';
import * as pb from '../gen/dashboard/data_pb';
import {isPick, onDays, picksFor, sessionDay} from './picks';
import type {InitOf} from './types';

const MON = '2026-10-12';
const SUN = '2026-10-18';

function session(id: string, extra: InitOf<typeof pb.AllocationSchema> = {}) {
  return create(pb.AllocationSchema, {
    id,
    itemId: 'x',
    date: SUN,
    plannedHours: 2,
    ...extra,
  });
}

describe('picks', () => {
  const pick = session('pick', {forWeek: true});

  it('are open, untimed sessions marked for the week ending on their date', () => {
    expect(isPick(pick)).toBe(true);
    // Moved, timed or ticked off by a version that doesn't know the mark.
    for (const changed of [
      {date: '2026-10-14'},
      {start: '10:00'},
      {done: true},
      {forWeek: undefined},
    ])
      expect(isPick({...pick, ...changed})).toBe(false);
  });

  it('are listed for their week and left out of its days', () => {
    const sunday = session('sunday');
    const all = [
      pick,
      sunday,
      session('next', {date: '2026-10-25', forWeek: true}),
    ];
    expect(picksFor(all, MON)).toEqual([pick]);
    expect(onDays(all)).toEqual([sunday]);
    expect(onDays(all)).toBe(onDays(all));
    const none = [sunday];
    expect(onDays(none)).toBe(none);
  });

  it('say their week where a session says its day', () => {
    expect(sessionDay(pick)).toBe('Week of 12 Oct');
    expect(sessionDay(session('sunday'))).toBe('Sun 18 Oct');
  });
});
