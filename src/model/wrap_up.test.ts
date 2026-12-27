import {create} from '@bufbuild/protobuf';
import {describe, expect, it} from 'vitest';
import * as pb from '../gen/dashboard/data_pb';
import {ItemStatus, emptyData, type AppData, type InitOf} from './types';
import {reviewWeek, weekRoom, weekToWrapUp} from './wrap_up';

const WEEK = '2026-10-05';
const SUN = '2026-10-11';
const NEXT = '2026-10-12';

function session(
  itemId: string,
  date: string,
  plannedHours: number,
  extra: InitOf<typeof pb.AllocationSchema> = {},
) {
  return create(pb.AllocationSchema, {
    id: `${itemId}-${date}`,
    itemId,
    date,
    plannedHours,
    ...extra,
  });
}

function withData(allocations: AppData['allocations']): AppData {
  const project = (id: string) => create(pb.ProjectSchema, {id, name: id});
  const item = (id: string, projectId: string, status = ItemStatus.TODO) =>
    create(pb.ItemSchema, {id, projectId, title: id, status});
  return {
    ...emptyData(),
    projects: [project('p'), project('q')],
    items: [
      item('a', 'p'),
      item('b', 'q'),
      item('finished', 'q', ItemStatus.DONE),
    ],
    allocations,
  };
}

describe('weekToWrapUp', () => {
  it('is the week shown from its last day on, before that the one before', () => {
    expect(weekToWrapUp(WEEK, SUN)).toBe(WEEK);
    expect(weekToWrapUp(WEEK, '2026-11-20')).toBe(WEEK);
    expect(weekToWrapUp(WEEK, '2026-10-10')).toBe('2026-09-28');
  });

  it('is the week ending today on the page of the next one', () => {
    expect(weekToWrapUp(NEXT, SUN)).toBe(WEEK);
    expect(weekToWrapUp(NEXT, '2026-10-10')).toBeUndefined();
    expect(weekToWrapUp('2026-10-19', SUN)).toBeUndefined();
  });
});

describe('reviewWeek', () => {
  it('sets done against planned, projects with leftovers first', () => {
    const pick = session('b', SUN, 2, {forWeek: true, id: 'pick'});
    const late = session('b', SUN, 1);
    const review = reviewWeek(
      withData([
        session('a', WEEK, 5, {done: true, actualHours: 6}),
        pick,
        late,
        session('b', '2026-10-06', 3, {done: true}),
        session('b', NEXT, 4),
      ]),
      WEEK,
    );
    expect(review).toMatchObject({planned: 11, done: 9, left: 2});
    expect(review.projects.map(p => p.project.id)).toEqual(['q', 'p']);
    expect(review.projects[0].left.map(l => l.alloc)).toEqual([late, pick]);
  });

  it('leaves out what a finished task didn’t need', () => {
    const data = withData([
      session('finished', WEEK, 2),
      session('finished', SUN, 1, {done: true}),
    ]);
    expect(reviewWeek(data, WEEK)).toMatchObject({
      planned: 1,
      done: 1,
      left: 0,
    });
  });
});

describe('weekRoom', () => {
  it('counts what’s planned, not what’s missed, against the week’s capacity', () => {
    const data = withData([
      session('a', '2026-09-29', 10, {done: true}),
      session('a', WEEK, 2),
      session('a', '2026-10-06', 1, {done: true}),
      session('a', SUN, 3, {forWeek: true}),
    ]);
    const room = (settings: Partial<AppData['settings']>, week = WEEK) =>
      weekRoom(
        {...data, settings: {...data.settings, ...settings}},
        '2026-10-07',
        week,
      );
    expect(room({})).toEqual({hours: 4, capacity: 10});
    expect(room({planCapacity: 20}, NEXT)).toEqual({hours: 0, capacity: 20});
    const weekCapacity = {[WEEK]: create(pb.WeekCapacitySchema, {hours: 6})};
    expect(room({planCapacity: 20, weekCapacity}).capacity).toBe(6);
  });
});
