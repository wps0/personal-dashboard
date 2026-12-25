import {create} from '@bufbuild/protobuf';
import {describe, expect, it} from 'vitest';
import * as pb from '../gen/dashboard/data_pb';
import {weekCapacity} from './week_capacity';

const WEEK = '2026-10-12';
const own = (hours: number | undefined, note = '') => ({
  [WEEK]: create(pb.WeekCapacitySchema, {hours, note}),
});

describe('weekCapacity', () => {
  it('is the week’s own number, then every week’s, then the usual hours', () => {
    const all = {planCapacity: 20, weekCapacity: own(6, 'Exams')};
    expect(weekCapacity(all, WEEK, 17)).toEqual({
      hours: 6,
      own: true,
      note: 'Exams',
    });
    expect(weekCapacity(all, '2026-10-19', 17)).toEqual({hours: 20, own: true});
    const usual = {weekCapacity: {}};
    expect(weekCapacity(usual, WEEK, 17)).toEqual({hours: 17, own: false});
    expect(weekCapacity(usual, WEEK, undefined).hours).toBeUndefined();
  });

  it('takes 0h as a number, and a note without one', () => {
    expect(weekCapacity({weekCapacity: own(0)}, WEEK, 17)).toEqual({
      hours: 0,
      own: true,
    });
    expect(
      weekCapacity({weekCapacity: own(undefined, 'Trip')}, WEEK, 17),
    ).toEqual({hours: 17, own: false, note: 'Trip'});
  });
});
