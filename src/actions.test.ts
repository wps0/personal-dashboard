import {create} from '@bufbuild/protobuf';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  backToWeek,
  addGroup,
  addProject,
  addReserved,
  addSessionFor,
  addTasks,
  carryOver,
  changeDayCapacity,
  changeItem,
  changeProject,
  deleteArea,
  advanceStatus,
  deleteGroup,
  deleteItem,
  deleteItems,
  eventToSession,
  eventToTask,
  deleteWorkSpan,
  foldGroup,
  importClasses,
  importCurriculum,
  planSession,
  planSessions,
  logAsPlanned,
  logHours,
  logWork,
  moveToGroup,
  renameGroup,
  sessionToEvent,
  setEventKind,
  setStatus,
  setWeekCapacity,
  setWeekTarget,
  typeDayNote,
  typeDescription,
  typeInItem,
  typeMonthNote,
  updateWorkSpan,
} from './actions';
import * as pb from './gen/dashboard/data_pb';
import {ItemKind, ItemStatus, emptyData} from './model/types';
import {isPick} from './model/picks';
import {occurrenceKey, shownEvent} from './model/recurrence';
import {useStore} from './store';
import {clearHistory, undoLast, useToasts} from './toast';
import type {ClassMeeting, Proposal} from './usos/usos';

function meeting(key: string, date: string): ClassMeeting {
  return {
    key,
    type: 'WYK',
    course: 'Analiza',
    date,
    start: '10:15',
    end: '12:00',
  };
}

describe('importClasses', () => {
  let projectId: string;
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
    const area = useStore.getState().addArea('University');
    projectId = useStore.getState().addProject(area, 'Analiza');
  });

  const shown: Proposal[] = [
    {projectId: '', meeting: meeting('a', '2026-10-14')},
    {projectId: '', meeting: meeting('b', '2026-10-21')},
  ];

  it('adds the chosen classes as tasks and remembers every class shown', () => {
    const all = shown.map(p => ({...p, projectId}));
    importClasses([all[1]], all, new Set(['b']));
    const {items, allocations, settings} = useStore.getState().data;
    expect(items).toMatchObject([
      {
        projectId,
        kind: ItemKind.CLASS,
        title: 'WYK · Wed 21 Oct, 10:15',
        heldOn: '2026-10-21',
        estimateHours: 1.75,
        source: {source: {case: 'usosMeeting', value: 'b'}},
      },
    ]);
    // Planned like the class itself: its day, start and length.
    expect(allocations).toMatchObject([
      {
        itemId: items[0].id,
        date: '2026-10-21',
        start: '10:15',
        plannedHours: 1.75,
        done: false,
      },
    ]);
    // Only the skipped class: the imported one is known by its task.
    expect(settings.usos.handled).toEqual(['a']);
    expect(useToasts.getState().toasts[0].message).toBe(
      'Imported 1 class from USOS',
    );
  });

  it('is one undo step', () => {
    const all = shown.map(p => ({...p, projectId}));
    importClasses(all, all, new Set(['a', 'b']));
    expect(useStore.getState().data.items).toHaveLength(2);
    expect(useStore.getState().data.allocations).toHaveLength(2);
    undoLast();
    expect(useStore.getState().data.items).toHaveLength(0);
    expect(useStore.getState().data.allocations).toHaveLength(0);
    expect(useStore.getState().data.settings.usos.handled).toEqual([]);
  });

  it('frees a class whose project was deleted, to import it elsewhere', () => {
    const all = shown.map(p => ({...p, projectId}));
    importClasses(all, all, new Set(['a', 'b']));
    useStore.getState().deleteProject(projectId);
    const {items, settings} = useStore.getState().data;
    expect(items).toEqual([]);
    expect(settings.usos.handled).toEqual([]);
  });

  it('plans only the classes chosen for the calendar', () => {
    const all = shown.map(p => ({...p, projectId}));
    importClasses(all, all, new Set(['b']));
    const {items, allocations} = useStore.getState().data;
    expect(items).toHaveLength(2);
    expect(items[0].estimateHours).toBe(1.75);
    expect(allocations).toMatchObject([{itemId: items[1].id}]);
  });

  it('can offer skipped classes again', () => {
    const all = shown.map(p => ({...p, projectId}));
    importClasses([], all, new Set());
    useStore.getState().clearUsosHandled();
    expect(useStore.getState().data.settings.usos.handled).toEqual([]);
  });

  it('imports into the picked group and remembers it for next time', () => {
    const [a, b] = shown.map(p => ({...p, projectId}));
    const g = useStore.getState().addGroup(projectId, 'Classes');
    const data = () => useStore.getState().data;
    importClasses([a], [a], new Set(['a']), new Map([[projectId, g]]));
    expect(data().items.map(i => i.groupId)).toEqual([g]);
    expect(data().projects[0].importGroupId).toBe(g);
    // Not picked this time: the remembered group.
    importClasses([b], [b], new Set(['b']));
    expect(data().items.map(i => i.groupId)).toEqual([g, g]);
    undoLast();
    undoLast();
    expect(data().items).toEqual([]);
    expect(data().projects[0].importGroupId).toBeUndefined();
  });

  it('imports into a group and plans only the classes chosen for the calendar', () => {
    const all = shown.map(p => ({...p, projectId}));
    const g = useStore.getState().addGroup(projectId, 'Classes');
    importClasses(all, all, new Set(['b']), new Map([[projectId, g]]));
    const {items, allocations} = useStore.getState().data;
    expect(items.map(i => i.groupId)).toEqual([g, g]);
    expect(allocations).toMatchObject([{itemId: items[1].id}]);
  });

  it('imports into no group when picked, or when the remembered one is gone', () => {
    const [a, b] = shown.map(p => ({...p, projectId}));
    const g = useStore.getState().addGroup(projectId, 'Classes');
    const data = () => useStore.getState().data;
    importClasses([a], [a], new Set(['a']), new Map([[projectId, g]]));
    useStore.getState().deleteGroup(projectId, g);
    importClasses([b], [b], new Set(['b']));
    expect(data().items.map(i => i.groupId)).toEqual([undefined, undefined]);
    expect(data().projects[0].importGroupId).toBeUndefined();
  });

  it('skipping everything only remembers the classes', () => {
    const all = shown.map(p => ({...p, projectId}));
    importClasses([], all, new Set());
    expect(useStore.getState().data.items).toHaveLength(0);
    expect(useStore.getState().data.settings.usos.handled).toEqual(['a', 'b']);
    expect(useToasts.getState().toasts[0].message).toBe('Skipped 2 classes');
  });
});

describe('item groups', () => {
  let projectId: string;
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
    const area = useStore.getState().addArea('University');
    projectId = useStore.getState().addProject(area, 'Analiza');
  });
  const data = () => useStore.getState().data;
  const lastToast = () => useToasts.getState().toasts.at(-1)?.message;

  it('adding and renaming are undoable without a toast', () => {
    const id = addGroup(projectId, 'Lectures');
    renameGroup(projectId, id, 'Classes');
    expect(data().projects[0].groups).toMatchObject([{id, name: 'Classes'}]);
    expect(useToasts.getState().toasts).toEqual([]);
    undoLast();
    expect(data().projects[0].groups[0].name).toBe('Lectures');
    undoLast();
    expect(data().projects[0].groups).toEqual([]);
  });

  it('deleting a group shows a toast, and undo puts its items back in it', () => {
    const id = addGroup(projectId, 'Classes');
    const [item] = useStore
      .getState()
      .addItems(projectId, [{title: 'L1', groupId: id}]);
    deleteGroup(projectId, data().projects[0].groups[0]);
    expect(lastToast()).toBe('Deleted group “Classes”');
    expect(data().items).toMatchObject([{id: item, groupId: undefined}]);
    undoLast();
    expect(data().projects[0].groups).toHaveLength(1);
    expect(data().items).toMatchObject([{id: item, groupId: id}]);
  });

  it('moves all items of a kind in one undoable step', () => {
    const id = addGroup(projectId, 'Classes');
    useStore.getState().addItems(projectId, [
      {title: 'L1', kind: ItemKind.CLASS},
      {title: 'Essay', kind: ItemKind.ASSIGNMENT},
      {title: 'L2', kind: ItemKind.CLASS},
    ]);
    const group = data().projects[0].groups[0];
    moveToGroup(
      data().items.filter(i => i.kind === ItemKind.CLASS),
      group,
    );
    expect(lastToast()).toBe('Moved 2 items to “Classes”');
    expect(data().items.map(i => i.groupId)).toEqual([id, undefined, id]);
    undoLast();
    expect(data().items.map(i => i.groupId)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('folding is kept in the data and is a quiet undo step', () => {
    const id = addGroup(projectId, 'Classes');
    const [item] = useStore.getState().addItems(projectId, [{title: 'L1'}]);
    moveToGroup(
      data().items.filter(i => i.id === item),
      data().projects[0].groups[0],
    );
    foldGroup(projectId, id, true);
    foldGroup(projectId, null, true);
    expect(data().projects[0].groups[0].collapsed).toBe(true);
    expect(data().projects[0].ungroupedCollapsed).toBe(true);
    expect(useToasts.getState().toasts).toEqual([]);
    undoLast();
    undoLast();
    expect(data().projects[0].groups[0].collapsed).toBe(false);
    // The change before it can still be undone.
    undoLast();
    expect(data().items[0].groupId).toBeUndefined();
  });

  it('moving one item is quiet', () => {
    addGroup(projectId, 'Classes');
    useStore.getState().addItems(projectId, [{title: 'L1'}]);
    moveToGroup(data().items, data().projects[0].groups[0]);
    expect(useToasts.getState().toasts).toEqual([]);
    expect(data().items[0].groupId).toBe(data().projects[0].groups[0].id);
  });
});

describe('several tasks at once', () => {
  let projectId: string;
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
    const area = useStore.getState().addArea('University');
    projectId = useStore.getState().addProject(area, 'Analiza');
    useStore
      .getState()
      .addItems(projectId, [{title: 'L1'}, {title: 'L2'}, {title: 'L3'}]);
  });
  const data = () => useStore.getState().data;
  const lastToast = () => useToasts.getState().toasts.at(-1)?.message;

  it('deletes them with their planned time, in one undo step', () => {
    const [a, b] = data().items;
    useStore.getState().addAllocation(a.id, '2026-12-08', 1);
    deleteItems([a, b]);
    expect(lastToast()).toBe('Deleted 2 tasks');
    expect(data().items.map(i => i.title)).toEqual(['L3']);
    expect(data().allocations).toEqual([]);
    undoLast();
    expect(data().items.map(i => i.title)).toEqual(['L1', 'L2', 'L3']);
    expect(data().allocations).toHaveLength(1);
  });

  it('gives them one status, in one undo step', () => {
    const [a, , c] = data().items;
    setStatus([a, c], ItemStatus.DONE);
    expect(lastToast()).toBe('2 tasks: done');
    expect(data().items.map(i => i.status)).toEqual([
      ItemStatus.DONE,
      ItemStatus.TODO,
      ItemStatus.DONE,
    ]);
    undoLast();
    expect(data().items.every(i => i.status === ItemStatus.TODO)).toBe(true);
  });

  it('names a single task', () => {
    setStatus([data().items[1]], ItemStatus.DOING);
    expect(lastToast()).toBe('“L2”: in progress');
  });
});

describe('importCurriculum', () => {
  let projectId: string;
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
    const area = useStore.getState().addArea('University');
    projectId = useStore.getState().addProject(area, 'Analiza');
    useStore.getState().updateProject(projectId, {overviewDoc: '## Goals'});
  });
  const data = () => useStore.getState().data;
  const items = [
    {kind: ItemKind.CLASS, title: '1. Granice'},
    {kind: ItemKind.CLASS, title: '2. Pochodne'},
  ];

  it('creates the items in the group, remembers it and adds the notes', () => {
    const g = useStore.getState().addGroup(projectId, 'Lectures');
    importCurriculum(projectId, items, g, 'Odd weeks only.');
    expect(data().items).toMatchObject([
      {title: '1. Granice', groupId: g},
      {title: '2. Pochodne', groupId: g},
    ]);
    expect(data().projects[0]).toMatchObject({
      importGroupId: g,
      overviewDoc: '## Goals\n\n## Course notes\n\nOdd weeks only.\n',
    });
    expect(useToasts.getState().toasts[0].message).toBe(
      'Imported 2 classes from the curriculum',
    );
  });

  it('is one undo step, and can import into no group', () => {
    importCurriculum(projectId, items, '');
    expect(data().items.map(i => i.groupId)).toEqual([undefined, undefined]);
    expect(data().projects[0].overviewDoc).toBe('## Goals');
    undoLast();
    expect(data().items).toEqual([]);
  });
});

describe('planSessions', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });

  it('plans the suggested sessions, untimed, in one undo step', () => {
    const area = useStore.getState().addArea('University');
    const p = useStore.getState().addProject(area, 'OS');
    const [item] = useStore.getState().addItems(p, [{title: 'Lab 4 report'}]);
    planSessions(item, [
      {date: '2026-11-11', hours: 1.75},
      {date: '2026-11-12', hours: 1.75},
    ]);
    const data = () => useStore.getState().data;
    expect(data().allocations).toMatchObject([
      {itemId: item, date: '2026-11-11', plannedHours: 1.75},
      {itemId: item, date: '2026-11-12', plannedHours: 1.75},
    ]);
    expect(data().allocations.map(a => a.start)).toEqual([
      undefined,
      undefined,
    ]);
    expect(useToasts.getState().toasts[0].message).toBe('Planned 2 sessions');
    undoLast();
    expect(data().allocations).toEqual([]);
  });
});

describe('reserved time', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });

  it('is a reserved event, added with a toast and undone in one step', () => {
    addReserved({
      date: '2026-10-12',
      start: '18:00',
      end: '19:30',
      title: 'Gym',
      recurrence: undefined,
    });
    expect(useStore.getState().data.events).toMatchObject([
      {kind: pb.EventKind.RESERVED, title: 'Gym', start: '18:00'},
    ]);
    expect(useToasts.getState().toasts.at(-1)?.message).toBe(
      'Reserved 18:00 – 19:30',
    );
    undoLast();
    expect(useStore.getState().data.events).toEqual([]);
  });
});

describe('the work log', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });
  const log = () =>
    useStore.getState().data.workLog.map(s => `${s.date} ${s.start}–${s.end}`);

  it('logs a day as planned in one undo step', () => {
    // Work on weekdays, from Monday 5 Oct.
    addReserved({
      date: '2026-10-05',
      start: '09:00',
      end: '17:00',
      title: 'Work',
      recurrence: create(pb.RecurrenceSchema, {
        unit: pb.RecurrenceUnit.WEEK,
        weekdays: [1, 2, 3, 4, 5],
      }),
    });
    clearHistory();
    expect(logAsPlanned('2026-10-12')).toBe(1);
    expect(log()).toEqual(['2026-10-12 09:00–17:00']);
    expect(logAsPlanned('2026-10-11')).toBe(0); // Sunday: nothing planned
    undoLast();
    expect(log()).toEqual([]);
  });

  it('logs planned work past midnight on the day each part is done', () => {
    addReserved({
      date: '2026-10-12',
      start: '22:00',
      end: '02:00',
      title: 'Work',
    });
    expect(logAsPlanned('2026-10-12')).toBe(1);
    expect(log()).toEqual(['2026-10-12 22:00–23:59']);
    expect(logAsPlanned('2026-10-13')).toBe(1);
    expect(log().at(-1)).toBe('2026-10-13 00:00–02:00');
    expect(logAsPlanned('2026-10-13')).toBe(0);
  });

  it('cuts a stretch past midnight in two, in one undo step', () => {
    logWork('2026-10-12', '22:00', '02:00');
    const both = ['2026-10-12 22:00–23:59', '2026-10-13 00:00–02:00'];
    expect(log()).toEqual(both);
    undoLast();
    expect(log()).toEqual([]);
    // Changed to end past midnight; then again, to a later end.
    logWork('2026-10-12', '21:00', '23:00');
    const [s] = useStore.getState().data.workLog;
    updateWorkSpan(s.id, {start: '22:00', end: '02:00', note: 'Release'});
    expect(log()).toEqual(both);
    expect(useStore.getState().data.workLog[1].note).toBe('Release');
    updateWorkSpan(s.id, {end: '03:30'});
    expect(log()).toEqual([both[0], '2026-10-13 00:00–03:30']);
    undoLast();
    undoLast();
    expect(log()).toEqual(['2026-10-12 21:00–23:00']);
  });

  it('logs, changes and removes stretches, with undo', () => {
    logWork('2026-10-12', '08:30', '12:00');
    const [s] = useStore.getState().data.workLog;
    updateWorkSpan(s.id, {end: '12:30'});
    expect(log()).toEqual(['2026-10-12 08:30–12:30']);
    deleteWorkSpan(useStore.getState().data.workLog[0]);
    expect(log()).toEqual([]);
    expect(useToasts.getState().toasts.at(-1)?.message).toBe(
      'Removed 08:30 – 12:30 from the work log',
    );
    undoLast();
    expect(log()).toHaveLength(1);
  });

  it('logs hours without a time of day, with undo', () => {
    const id = logHours('2026-10-12', 8);
    expect(useStore.getState().data.workLog).toMatchObject([
      {id, date: '2026-10-12', start: '', end: '', hours: 8},
    ]);
    updateWorkSpan(id, {hours: 7.5});
    expect(useStore.getState().data.workLog[0].hours).toBe(7.5);
    deleteWorkSpan(useStore.getState().data.workLog[0]);
    expect(useToasts.getState().toasts.at(-1)?.message).toBe(
      'Removed 7h 30m from the work log',
    );
    undoLast();
    undoLast();
    undoLast();
    expect(useStore.getState().data.workLog).toEqual([]);
  });

  it('sets a week’s own target and goes back to the default', () => {
    setWeekTarget('2026-10-12', 32);
    expect(useStore.getState().data.settings.weekWorkTargets).toEqual({
      '2026-10-12': 32,
    });
    setWeekTarget('2026-10-12', null);
    expect(useStore.getState().data.settings.weekWorkTargets).toEqual({});
  });

  it('sets a week’s own capacity and a note, and drops it when both are gone', () => {
    const own = () => useStore.getState().data.settings.weekCapacity;
    setWeekCapacity('2026-10-12', {hours: 0});
    setWeekCapacity('2026-10-12', {note: 'Skiing'});
    expect(own()).toMatchObject({'2026-10-12': {hours: 0, note: 'Skiing'}});
    setWeekCapacity('2026-10-12', {hours: undefined});
    expect(own()['2026-10-12'].hours).toBeUndefined();
    setWeekCapacity('2026-10-12', {note: ''});
    expect(own()).toEqual({});
    undoLast();
    expect(own()).toMatchObject({'2026-10-12': {note: 'Skiing'}});
  });
});

describe('advanceStatus', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });

  it('moves a task on: to do, in progress, done, to do; each undoable, quietly', () => {
    const area = useStore.getState().addArea('University');
    const p = useStore.getState().addProject(area, 'OS');
    useStore.getState().addItems(p, [{title: 'Lab 4'}]);
    const item = () => useStore.getState().data.items[0];
    const statuses = [];
    for (let i = 0; i < 3; i++) {
      advanceStatus(item());
      statuses.push(item().status);
    }
    expect(statuses).toEqual([
      pb.ItemStatus.DOING,
      pb.ItemStatus.DONE,
      pb.ItemStatus.TODO,
    ]);
    expect(useToasts.getState().toasts).toEqual([]);
    undoLast();
    expect(item().status).toBe(pb.ItemStatus.DONE);
  });
});

describe('changeItem', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });

  it('is a quiet undo step, and leaves the ones before it undoable', () => {
    const s = useStore.getState();
    const area = s.addArea('University');
    const [os, db] = [s.addProject(area, 'OS'), s.addProject(area, 'DB')];
    const groupId = s.addGroup(os, 'Labs');
    s.addItems(os, [{title: 'Lab 4', groupId}]);
    const item = () => useStore.getState().data.items[0];
    planSession(item().id, '2026-10-14', 2);

    changeItem(item(), {projectId: db}, 'moved to DB');
    expect(item()).toMatchObject({projectId: db, groupId: undefined});
    changeItem(item(), {estimateHours: 3}, 'estimate changed');
    expect(useToasts.getState().toasts).toEqual([]);

    undoLast();
    undoLast();
    expect(item()).toMatchObject({projectId: os, groupId});
    undoLast();
    expect(useStore.getState().data.allocations).toEqual([]);
  });
});

describe('carryOver', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
    useStore.getState().setWorkSettings({workTarget: 40});
  });
  const targets = () => useStore.getState().data.settings.weekWorkTargets;
  // The week from Monday 5 Oct, and the next one.
  const log = (hours: number) =>
    useStore.getState().addWorkHours('2026-10-06', hours);

  it('moves a shortfall to next week, keeping the total, in one undo step', () => {
    log(35);
    carryOver('2026-10-05');
    expect(targets()).toEqual({'2026-10-05': 35, '2026-10-12': 45});
    expect(useToasts.getState().toasts[0].message).toBe(
      "Added 5h to next week's target",
    );
    // Nothing left to move.
    carryOver('2026-10-05');
    expect(targets()).toEqual({'2026-10-05': 35, '2026-10-12': 45});
    undoLast();
    expect(targets()).toEqual({});
  });

  it('takes hours over the target off next week, from its own target', () => {
    log(42.5);
    setWeekTarget('2026-10-12', 30);
    carryOver('2026-10-05');
    expect(targets()).toEqual({'2026-10-05': 42.5, '2026-10-12': 27.5});
    expect(useToasts.getState().toasts.at(-1)?.message).toBe(
      "Took 2h 30m off next week's target",
    );
  });

  it('does nothing without a target', () => {
    useStore.getState().setWorkSettings({workTarget: 0});
    log(5);
    carryOver('2026-10-05');
    expect(targets()).toEqual({});
  });
});

describe('deleteArea', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });

  it('deletes an area with its projects, tasks and sessions; Undo brings them all back', () => {
    const st = useStore.getState();
    const uni = st.addArea('University');
    const home = st.addArea('Home');
    const os = st.addProject(uni, 'OS');
    st.addProject(uni, 'Networks');
    st.addProject(home, 'Garden');
    st.addItems(os, [{title: 'Lab 4'}]);
    const item = useStore.getState().data.items[0].id;
    st.addAllocation(item, '2026-11-10', 2);
    // A change before it, to check that history before the delete survives.
    renameGroup(os, addGroup(os, 'Lab'), 'Labs');
    const before = useStore.getState().data;

    deleteArea(useStore.getState().data.areas[0]);
    const d = useStore.getState().data;
    expect(d.areas.map(a => a.name)).toEqual(['Home']);
    expect(d.projects.map(p => p.name)).toEqual(['Garden']);
    expect(d.items).toEqual([]);
    expect(d.allocations).toEqual([]);
    expect(useToasts.getState().toasts[0].message).toBe(
      'Deleted “University” and its 2 projects',
    );

    undoLast();
    expect(useStore.getState().data).toBe(before);
    // The steps before it still undo: the rename, here.
    undoLast();
    expect(useStore.getState().data.projects[0].groups[0].name).toBe('Lab');
  });

  it('says so plainly for an area without projects', () => {
    useStore.getState().addArea('Empty');
    deleteArea(useStore.getState().data.areas[0]);
    expect(useStore.getState().data.areas).toEqual([]);
    expect(useToasts.getState().toasts[0].message).toBe('Deleted “Empty”');
  });
});

describe("changing a calendar entry's type", () => {
  let projectId: string;
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
    const area = useStore.getState().addArea('University');
    projectId = useStore.getState().addProject(area, 'Operating Systems');
  });
  const data = () => useStore.getState().data;
  const event = (patch = {}) => {
    const id = useStore.getState().addEvent({
      date: '2026-11-18',
      start: '10:15',
      end: '12:00',
      title: 'OS lecture',
      notes: 'Room 3180',
      ...patch,
    });
    return data().events.find(e => e.id === id)!;
  };

  it('an event becomes a task in a course, planned at its time, in one undo step', () => {
    eventToTask(event(), projectId, ItemKind.CLASS);
    const [item] = data().items;
    expect(item).toMatchObject({
      projectId,
      kind: ItemKind.CLASS,
      title: 'OS lecture',
      notes: 'Room 3180',
      estimateHours: 1.75,
    });
    expect(item.dueDate).toBeUndefined();
    expect(data().allocations).toMatchObject([
      {itemId: item.id, date: '2026-11-18', start: '10:15', plannedHours: 1.75},
    ]);
    expect(data().events).toEqual([]);
    expect(useToasts.getState().toasts[0].message).toBe(
      '“OS lecture” is now a task in Operating Systems',
    );
    undoLast();
    expect(data().items).toEqual([]);
    expect(data().events).toHaveLength(1);
    expect(data().allocations).toEqual([]);
  });

  it('an all-day event becomes a task planned without a time', () => {
    eventToTask(event({allDay: true}), projectId);
    expect(data().items[0].estimateHours).toBeUndefined();
    expect(data().allocations[0].start).toBeUndefined();
  });

  it('of a repeating event, only that day becomes a task', () => {
    const series = event({
      recurrence: {unit: pb.RecurrenceUnit.WEEK},
    });
    const key = occurrenceKey(series.id, '2026-11-25');
    eventToTask(shownEvent(data().events, key)!, projectId);
    expect(data().allocations[0].date).toBe('2026-11-25');
    // Still there the week before and after, not that week.
    expect(
      shownEvent(data().events, occurrenceKey(series.id, '2026-11-18')),
    ).toBeDefined();
    expect(
      shownEvent(data().events, occurrenceKey(series.id, '2026-12-02')),
    ).toBeDefined();
    expect(shownEvent(data().events, key)).toBeUndefined();
  });

  it('an event becomes time for an existing task', () => {
    const [itemId] = useStore
      .getState()
      .addItems(projectId, [{title: 'Lab 4'}]);
    eventToSession(event(), itemId);
    expect(data().allocations).toMatchObject([
      {itemId, date: '2026-11-18', start: '10:15', plannedHours: 1.75},
    ]);
    expect(data().events).toEqual([]);
    undoLast();
    expect(data().allocations).toEqual([]);
    expect(data().events).toHaveLength(1);
  });

  it('an event becomes reserved time and back', () => {
    const e = event();
    setEventKind(e.id, 'all', pb.EventKind.RESERVED);
    expect(data().events[0].kind).toBe(pb.EventKind.RESERVED);
    setEventKind(e.id, 'all', pb.EventKind.UNSPECIFIED);
    expect(data().events[0].kind).toBe(pb.EventKind.UNSPECIFIED);
    undoLast();
    expect(data().events[0].kind).toBe(pb.EventKind.RESERVED);
  });

  it('a session becomes an event again; the task stays', () => {
    const [itemId] = useStore
      .getState()
      .addItems(projectId, [{title: 'Lab 4'}]);
    useStore.getState().addAllocation(itemId, '2026-11-18', 1.5, '18:00');
    sessionToEvent(data().allocations[0]);
    expect(data().allocations).toEqual([]);
    expect(data().items).toHaveLength(1);
    expect(data().events).toMatchObject([
      {
        date: '2026-11-18',
        start: '18:00',
        end: '19:30',
        allDay: false,
        title: 'Lab 4',
      },
    ]);
    undoLast();
    expect(data().allocations).toHaveLength(1);
    expect(data().events).toEqual([]);
  });

  it('keeps the length of a session that runs past midnight', () => {
    const [id] = useStore.getState().addItems(projectId, [{title: 'Lab 4'}]);
    useStore.getState().addAllocation(id, '2026-11-18', 3, '23:00');
    sessionToEvent(data().allocations[0]);
    expect(data().events[0]).toMatchObject({start: '23:00', end: '02:00'});
  });
});

describe('addSessionFor', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
  });

  it('time on a done task counts as spent up to today, planned after', () => {
    const area = useStore.getState().addArea('University');
    const p = useStore.getState().addProject(area, 'OS');
    useStore
      .getState()
      .addItems(p, [
        {title: 'Lab 4', status: pb.ItemStatus.DONE},
        {title: 'Lab 5'},
      ]);
    const [done, open] = useStore.getState().data.items;
    addSessionFor(done, '2020-01-06', 1.5, '18:00');
    addSessionFor(done, '2999-01-06', 1);
    addSessionFor(open, '2020-01-06', 1);
    expect(useStore.getState().data.allocations.map(a => a.done)).toEqual([
      true,
      false,
      false,
    ]);
  });
});

describe('backToWeek', () => {
  beforeEach(() => vi.setSystemTime('2026-11-10T10:00:00'));
  afterEach(() => vi.useRealTimers());

  it('takes a session’s day away and joins it with the week’s pick, in one undo step', () => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    const s = useStore.getState();
    s.replaceAll(emptyData());
    clearHistory();
    const p = s.addProject(s.addArea('University'), 'OS');
    const [item] = s.addItems(p, [{title: 'Lab 4 report'}]);
    s.addPick(item, '2026-11-09', 1);
    s.addAllocation(item, '2026-11-20', 2, '10:00');
    const all = () => useStore.getState().data.allocations;
    const session = all().find(a => !isPick(a))!;
    backToWeek(session, '2026-11-09');
    expect(all()).toMatchObject([{date: '2026-11-15', plannedHours: 3}]);
    expect(isPick(all()[0])).toBe(true);
    // Already there: nothing to do.
    backToWeek(all()[0], '2026-11-09');
    undoLast();
    expect(all()).toHaveLength(2);
    // Once the week is over, there's nothing to go back to.
    backToWeek(session, '2020-01-06');
    expect(all().map(isPick)).toEqual([true]);
    expect(all()[0].plannedHours).toBe(1);
  });
});

describe('undo after other changes', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });

  it('still brings back a deleted task', () => {
    const area = useStore.getState().addArea('University');
    const projectId = addProject(area, 'Analiza');
    addTasks(projectId, [{title: 'Lab 1'}, {title: 'Lab 2'}]);
    const {data} = useStore.getState();
    const [project] = data.projects;
    deleteItem(data.items[0]);
    addTasks(projectId, [{title: 'Lab 3'}]);
    typeInItem(useStore.getState().data.items[0], {notes: 'Bring the kit'});
    typeDayNote('2999-10-12', 'Dentist');
    typeMonthNote('2999-10', 'Thesis');
    typeDescription(project, '## Goals');
    changeProject(project, {name: 'Analiza 2'});
    changeDayCapacity('2999-10-12', {delta: -1});
    for (let i = 0; i < 8; i++) undoLast();
    expect(useStore.getState().data).toBe(data);
  });
});
