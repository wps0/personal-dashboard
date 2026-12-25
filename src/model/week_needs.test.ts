import {create} from '@bufbuild/protobuf';
import {describe, expect, it} from 'vitest';
import * as pb from '../gen/dashboard/data_pb';
import {horizon} from './horizon';
import {
  ItemStatus,
  emptyData,
  type AppData,
  type InitOf,
  type Item,
} from './types';
import {weekLoad, weekNeeds} from './week_needs';

// A Wednesday; its week starts on Monday 5 October.
const TODAY = '2026-10-07';
const WEEK = '2026-10-05';
const NEXT = '2026-10-12';

function item(id: string, extra: InitOf<typeof pb.ItemSchema> = {}): Item {
  return create(pb.ItemSchema, {
    id,
    projectId: 'p',
    title: id,
    status: ItemStatus.TODO,
    ...extra,
  });
}

function session(
  itemId: string,
  date: string,
  plannedHours: number,
  done = false,
) {
  return create(pb.AllocationSchema, {
    id: `${itemId}-${date}`,
    itemId,
    date,
    plannedHours,
    done,
  });
}

function withData(
  items: Item[],
  allocations: ReturnType<typeof session>[] = [],
): AppData {
  const d = emptyData();
  d.projects = ['p', 'q'].map(id =>
    create(pb.ProjectSchema, {
      id,
      name: id,
      createdAt: '2026-10-01T10:00:00.000Z',
    }),
  );
  d.items = items;
  d.allocations = allocations;
  return d;
}

const asks = (d: AppData, week = NEXT) =>
  weekNeeds(d, TODAY, week).projects.flatMap(p =>
    p.tasks.map(t => [t.item.id, t.ask]),
  );

describe('what a week needs', () => {
  it('is the long-term plan’s share, on the tasks due first', () => {
    // 12h over the weeks of 5, 12 and 19 October.
    const d = withData([
      item('late', {estimateHours: 9, dueDate: '2026-10-25'}),
      item('soon', {estimateHours: 3, dueDate: '2026-10-22'}),
    ]);
    const {need, projects} = weekNeeds(d, TODAY, NEXT);
    expect(need).toBe(horizon(d, TODAY, NEXT, 1)[0].weeks[0]);
    expect(projects.map(p => [p.need, p.has])).toEqual([[4, 0]]);
    expect(asks(d)).toEqual([
      ['soon', 3],
      ['late', 1],
    ]);
  });

  it('stays the same while the week is being planned', () => {
    const items = [
      item('a', {estimateHours: 6, dueDate: '2026-10-25'}),
      item('b', {estimateHours: 6, dueDate: '2026-10-25'}),
    ];
    const d = withData(items, [session('a', NEXT, 3)]);
    const [p] = weekNeeds(d, TODAY, NEXT).projects;
    expect([p.need, p.has]).toEqual([4, 3]);
    expect(p.tasks.map(t => [t.item.id, t.sessions.length, t.ask])).toEqual([
      ['a', 1, 1],
    ]);
  });

  it('keeps a task planned in the week once the project has enough', () => {
    const d = withData(
      [item('a', {estimateHours: 6, dueDate: '2026-10-25'})],
      [session('a', '2026-10-14', 2)],
    );
    expect(asks(d)).toEqual([['a', 0]]);
  });

  it('counts what was due before the week and isn’t planned', () => {
    const d = withData([
      item('missed', {estimateHours: 2, dueDate: '2026-10-09'}),
      item('later', {projectId: 'q', estimateHours: 9, dueDate: '2026-10-25'}),
    ]);
    const {need, projects} = weekNeeds(d, TODAY, NEXT);
    expect(need).toBe(5);
    // What's due comes first, however little it is.
    expect(projects.map(p => p.project.id)).toEqual(['p', 'q']);
    expect(asks(d)[0]).toEqual(['missed', 2]);
  });

  it('has a task due in the week also without an estimate', () => {
    const d = withData([
      item('due', {dueDate: '2026-10-14'}),
      item('someday'),
      item('undated', {projectId: 'q', estimateHours: 4}),
    ]);
    expect(asks(d)).toEqual([['due', 1]]);
  });

  it('lists what’s picked, which leaves less to ask for', () => {
    const pick = (id: string, hours: number, date = '2026-10-18') => ({
      ...session(id, date, hours),
      forWeek: true,
    });
    const d = withData(
      [
        item('a', {estimateHours: 6, dueDate: '2026-10-25'}),
        item('b', {estimateHours: 6, dueDate: '2026-10-25'}),
        item('c', {projectId: 'q', estimateHours: 3}),
        item('done', {projectId: 'q', estimateHours: 1}),
      ],
      [pick('a', 3), pick('c', 1, '2026-10-25'), pick('done', 1, '2026-10-25')],
    );
    const {projects, others} = weekNeeds(d, TODAY, NEXT);
    const p = projects.find(x => x.project.id === 'p')!;
    expect([p.need, p.has]).toEqual([4, 3]);
    expect(
      p.tasks.map(t => [t.item.id, t.picks.length, t.ask, t.left]),
    ).toEqual([['a', 1, 1, 3]]);
    // All of 'done' is picked for the week after, so there's nothing left.
    const rest = weekNeeds(d, TODAY, '2026-09-28').others;
    expect(rest.map(b => [b.item.id, b.remaining])).toEqual([
      ['a', 3],
      ['b', 6],
      ['c', 2],
    ]);
    expect(others.map(b => b.item.id)).toContain('b');
  });

  it('leaves out missed sessions and asks for nothing in a past week', () => {
    const d = withData(
      [item('a', {estimateHours: 6, dueDate: '2026-10-11'})],
      [session('a', WEEK, 2), session('a', '2026-10-06', 1, true)],
    );
    expect(weekNeeds(d, TODAY, WEEK).projects[0].has).toBe(1);
    expect(weekNeeds(d, TODAY, '2026-09-28').projects).toEqual([]);
  });
});

describe('how full a week is', () => {
  const past = [session('a', '2026-09-29', 10, true)];
  const load = (
    allocations: AppData['allocations'],
    today: string,
    week: string,
    free: number,
    settings: Partial<AppData['settings']> = {},
  ) =>
    weekLoad(
      {allocations, settings: {...emptyData().settings, ...settings}},
      today,
      week,
      free,
    );

  it('goes by the hours you usually spend', () => {
    const now = [session('a', TODAY, 3), session('a', NEXT, 2)];
    expect(load([...past, ...now], TODAY, WEEK, 40)).toEqual({
      hours: 3,
      picked: 0,
      room: 10,
      by: 'usual',
    });
    const pick = {...session('a', '2026-10-11', 4), forWeek: true};
    expect(load([...past, pick], TODAY, WEEK, 40)).toMatchObject({
      hours: 4,
      picked: 4,
    });
  });

  it('goes by the free time when that’s less, or all there is', () => {
    const done = [session('a', '2026-10-06', 2, true)];
    expect(load([...past, ...done], TODAY, WEEK, 5)).toEqual({
      hours: 2,
      picked: 0,
      room: 7,
      by: 'free',
    });
    expect(load([], TODAY, NEXT, 40).by).toBe('free');
  });

  it('goes by your own number first, whatever the calendar leaves', () => {
    const settings = {
      planCapacity: 20,
      weekCapacity: {
        [NEXT]: create(pb.WeekCapacitySchema, {hours: 6, note: 'Exams'}),
      },
    };
    expect(load(past, TODAY, NEXT, 4, settings)).toMatchObject({
      room: 6,
      by: 'own',
      note: 'Exams',
    });
    expect(load(past, TODAY, WEEK, 4, settings)).toMatchObject({
      room: 20,
      by: 'own',
      note: undefined,
    });
  });

  it('has no measure for a past week without usual hours', () => {
    expect(load([], TODAY, '2026-09-28', 0)).toEqual({
      hours: 0,
      picked: 0,
      room: undefined,
      by: 'usual',
    });
  });
});
