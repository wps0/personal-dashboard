import {create} from '@bufbuild/protobuf';
import {describe, expect, it} from 'vitest';
import * as pb from '../gen/dashboard/data_pb';
import {
  canWait,
  horizon,
  pastWeeks,
  planSummary,
  planWeeks,
  spread,
  usualHours,
  weeksBehind,
} from './horizon';
import {
  ItemStatus,
  emptyData,
  type Allocation,
  type AppData,
  type Settings,
  type InitOf,
  type Item,
} from './types';

// A Wednesday; its week starts on Monday 5 October.
const TODAY = '2026-10-07';
const WEEK = '2026-10-05';

function item(id: string, extra: InitOf<typeof pb.ItemSchema> = {}): Item {
  return create(pb.ItemSchema, {
    id,
    projectId: 'p',
    title: id,
    status: ItemStatus.TODO,
    ...extra,
  });
}

function alloc(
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

function withItems(
  items: Item[],
  allocations: ReturnType<typeof alloc>[] = [],
  project: InitOf<typeof pb.ProjectSchema> = {},
): AppData {
  const d = emptyData();
  d.areas = [create(pb.AreaSchema, {id: 'a', name: 'Uni', color: '#fff'})];
  d.projects = [
    create(pb.ProjectSchema, {
      id: 'p',
      areaId: 'a',
      name: 'OS',
      createdAt: '2026-09-23T10:00:00.000Z',
      ...project,
    }),
  ];
  d.items = items;
  d.allocations = allocations;
  return d;
}

const rowOf = (d: AppData, n = 4) => horizon(d, TODAY, WEEK, n)[0];

describe('sharing hours out over weeks', () => {
  it('fills the emptiest first, up to an even level', () => {
    expect(spread([0, 0, 0], 6)).toEqual([2, 2, 2]);
    expect(spread([4, 0, 0], 2)).toEqual([0, 1, 1]);
    expect(spread([4, 0, 1], 7)).toEqual([0, 4, 3]);
    expect(spread([5], 3)).toEqual([3]);
  });
});

describe('the long-term plan', () => {
  it('spreads what a task still needs evenly up to its due date', () => {
    const d = withItems([
      item('lab', {estimateHours: 9, dueDate: '2026-10-22'}),
    ]);
    expect(rowOf(d)).toMatchObject({
      left: 9,
      weeks: [3, 3, 3, 0],
      end: '2026-10-22',
    });
  });

  it('counts planned sessions towards an even share, not on top of it', () => {
    const d = withItems(
      [item('lab', {estimateHours: 9, dueDate: '2026-10-22'})],
      [alloc('lab', '2026-10-08', 3)],
    );
    expect(rowOf(d)).toMatchObject({
      weeks: [3, 3, 3, 0],
      planned: [3, 0, 0, 0],
    });
  });

  it('says which tasks each week’s hours are for', () => {
    const d = withItems(
      [
        item('lab', {estimateHours: 9, dueDate: '2026-10-22'}),
        item('quiz', {estimateHours: 2, dueDate: '2026-10-09'}),
        item('read', {dueDate: '2026-10-09'}),
      ],
      [alloc('lab', '2026-10-14', 3)],
    );
    const row = rowOf(d);
    expect(row.weeks).toEqual([5, 3, 3, 0]);
    // Not the one with no estimate: it has no hours.
    expect(
      row.tasks.map(t => [t.item.id, t.weeks.join(), t.planned.join()]),
    ).toEqual([
      ['lab', '3,3,3,0', '0,3,0,0'],
      ['quiz', '2,0,0,0', '0,0,0,0'],
    ]);
  });

  it("counts this week's hours already spent, and leaves out missed sessions", () => {
    const d = withItems(
      [item('lab', {estimateHours: 9, dueDate: '2026-10-22'})],
      [
        alloc('lab', '2026-10-05', 1, {done: true, actualHours: 4}),
        alloc('lab', '2026-10-06', 2),
      ],
    );
    expect(rowOf(d)).toMatchObject({
      spent: 4,
      left: 5,
      weeks: [4, 2.5, 2.5, 0],
      planned: [4, 0, 0, 0],
    });
  });

  it('puts overdue work in this week', () => {
    const d = withItems([
      item('late', {estimateHours: 2, dueDate: '2026-10-01'}),
    ]);
    expect(rowOf(d).weeks).toEqual([2, 0, 0, 0]);
  });

  it("falls back to the project's due date, and says what has no date or estimate", () => {
    const tasks = [item('read', {estimateHours: 4}), item('someday')];
    expect(rowOf(withItems(tasks, [], {dueDate: '2026-10-14'}))).toMatchObject({
      weeks: [2, 2, 0, 0],
      undated: 0,
      unestimated: 1,
    });
    const none = rowOf(withItems(tasks));
    expect(none).toMatchObject({weeks: [0, 0, 0, 0], left: 4, undated: 4});
    expect(none.end).toBeUndefined();
  });

  it('counts sessions of a task with no estimate', () => {
    const d = withItems([item('call')], [alloc('call', '2026-10-13', 1.5)]);
    expect(rowOf(d)).toMatchObject({left: 1.5, weeks: [0, 1.5, 0, 0]});
  });

  it('shows weeks further on without moving their hours', () => {
    const d = withItems([
      item('lab', {estimateHours: 9, dueDate: '2026-10-22'}),
    ]);
    expect(horizon(d, TODAY, '2026-10-19', 2)[0].weeks).toEqual([3, 0]);
  });

  it('gives a project no hours before its start date', () => {
    const lab = item('lab', {estimateHours: 9, dueDate: '2026-10-29'});
    const from = (startDate: string) =>
      rowOf(withItems([lab], [], {startDate})).weeks;
    expect(from('2026-10-14')).toEqual([0, 3, 3, 3]);
    // Started long ago, it's still this week on.
    expect(from('2026-09-01')).toEqual([2.25, 2.25, 2.25, 2.25]);
    // Due before it starts: in the week it's due.
    expect(from('2026-11-20')).toEqual([0, 0, 0, 9]);
  });

  it('says what a full week can do without, and by how much', () => {
    const thesis = item('thesis', {estimateHours: 40, dueDate: '2026-12-11'});
    const d = withItems([thesis], [alloc('thesis', '2026-10-08', 1)]);
    // Ten weeks of 4h; the hour planned this week stays.
    expect(canWait(d, TODAY, WEEK)).toEqual([
      {project: d.projects[0], saved: 3},
    ]);
    // Not with something due soon.
    d.items.push(item('outline', {estimateHours: 2, dueDate: '2026-10-20'}));
    expect(canWait(d, TODAY, WEEK)).toEqual([]);
  });

  it('leaves out archived projects and those with nothing left to do', () => {
    const done = item('done', {status: ItemStatus.DONE});
    expect(horizon(withItems([done]), TODAY, WEEK, 4)).toEqual([]);
    expect(
      horizon(withItems([item('x')], [], {archived: true}), TODAY, WEEK, 4),
    ).toEqual([]);
    // Nothing in it yet, but it's due.
    expect(
      horizon(withItems([], [], {dueDate: '2026-11-01'}), TODAY, WEEK, 4),
    ).toHaveLength(1);
  });

  it('says how far a project is behind an even pace', () => {
    // Four weeks from 23 September to 21 October, two of them gone.
    const lab = item('lab', {estimateHours: 8, dueDate: '2026-10-21'});
    expect(weeksBehind(rowOf(withItems([lab])), TODAY)).toBe(2);
    const half = [alloc('lab', '2026-09-30', 4, {done: true})];
    expect(weeksBehind(rowOf(withItems([lab], half)), TODAY)).toBe(0);
  });
});

describe('the capacity of a week', () => {
  const done = {done: true};

  it('is the average of the past weeks, from the first session on', () => {
    const usual = (all: Allocation[]) => usualHours(all, TODAY);
    expect(usual([])).toBeUndefined();
    const sessions = [
      alloc('x', '2026-09-15', 12, done),
      // Nothing in the week of the 21st: it counts as 0h.
      alloc('x', '2026-09-30', 8, done),
      alloc('x', '2026-10-04', 7, {done: true, actualHours: 1}),
      // Not this week's, nor sessions never done.
      alloc('x', '2026-10-05', 30, done),
      alloc('x', '2026-10-01', 30),
    ];
    expect(pastWeeks(sessions, TODAY)).toEqual([
      {start: '2026-09-14', hours: 12},
      {start: '2026-09-21', hours: 0},
      {start: '2026-09-28', hours: 9},
    ]);
    expect(usual(sessions)).toBe(7);
    // Older than eight weeks: no longer counted.
    expect(usual([alloc('x', '2026-08-01', 50, done), ...sessions])).toBe(7);
  });

  it('is compared with what the plans need, in words', () => {
    const d = withItems([
      item('lab', {estimateHours: 24, dueDate: '2026-10-14'}),
      item('exam', {estimateHours: 8, dueDate: '2026-10-29'}),
    ]);
    const say = (capacity?: number, own?: Settings['weekCapacity']) =>
      planSummary(
        planWeeks(horizon(d, TODAY, WEEK, 4), d.areas, WEEK, 4, capacity, own),
        TODAY,
      );
    expect(say(10)).toEqual({
      main: 'Until 18 Oct your plans need 14h a week. Your capacity is 10h.',
      rest: 'That’s 8h overallocated in all.',
    });
    expect(say(20).main).toBe('Your plans fit.');
    expect(say().main).toBe('The busiest week is 5 Oct, with 14h.');
    expect(planSummary(planWeeks([], d.areas, WEEK, 4, 10), TODAY).main).toBe(
      'No hours to plan yet.',
    );
    // A week with its own hours, and one with only a note.
    const own = {
      '2026-10-12': create(pb.WeekCapacitySchema, {hours: 6, note: 'Trip'}),
      '2026-10-19': create(pb.WeekCapacitySchema, {note: 'Exams'}),
    };
    expect(say(10, own)).toEqual({
      main: 'Until 18 Oct your plans need 14h a week. Your capacity is 8h on average.',
      rest: 'That’s 12h overallocated in all.',
    });
    expect(
      planWeeks([], d.areas, WEEK, 3, 10, own).map(w => [w.capacity, w.note]),
    ).toEqual([
      [10, undefined],
      [6, 'Trip'],
      [10, 'Exams'],
    ]);
    // Own hours for one week, and nothing known of the others.
    expect(say(undefined, own).main).toBe(
      'The busiest week is 5 Oct, with 14h.',
    );
  });
});
