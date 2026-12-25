import {create} from '@bufbuild/protobuf';
import {describe as group, expect, it} from 'vitest';
import * as pb from '../gen/dashboard/data_pb';
import {sampleData} from '../model/sample';
import type {AppData} from '../model/types';
import {applyChoices, describe, keptSide} from './conflicts';
import {mergeData} from './merge';

function base() {
  return structuredClone(sampleData('2026-10-12'));
}
function edit(d: AppData, f: (d: AppData) => void) {
  const c = structuredClone(d);
  f(c);
  return c;
}

/** Both devices changed the first task's title and the first event. */
function conflicted() {
  const b = edit(base(), d => (d.items[0].dueDate = '2026-10-15'));
  const local = edit(b, d => {
    d.items[0].title = 'Local title';
    d.items[0].dueDate = '2026-10-20';
    d.events = d.events.slice(1); // deleted here
  });
  const remote = edit(b, d => {
    d.items[0].title = 'Remote title';
    d.items[0].dueDate = undefined;
    d.events[0].title = 'Moved there';
  });
  return {b, ...mergeData(b, local, remote)};
}

group('describe', () => {
  it('names the record and the field, with both values in words', () => {
    const {data, conflicts} = conflicted();
    const views = conflicts.map(c => describe(c, data));
    expect(views).toContainEqual({
      what: 'Task “Local title”',
      field: 'title',
      local: 'Local title',
      remote: 'Remote title',
    });
    expect(views).toContainEqual({
      what: 'Task “Local title”',
      field: 'due date',
      local: 'Tue, 20 Oct 2026',
      remote: 'Empty',
    });
    expect(views).toContainEqual({
      what: 'Event “Moved there”',
      field: '',
      local: 'Deleted',
      remote: 'Edited',
    });
  });

  it('describes notes, settings and sessions', () => {
    const data = base();
    const alloc = data.allocations[0];
    const item = data.items.find(i => i.id === alloc.itemId)!;
    expect(
      describe(
        {path: ['dayNotes', '2026-10-13'], local: 'a', remote: 'b'},
        data,
      ).what,
    ).toBe('Note for 13 Oct');
    expect(
      describe(
        {
          path: ['settings', 'defaultEventMinutes'],
          local: 30,
          remote: 45,
        },
        data,
      ),
    ).toEqual({
      what: 'Settings',
      field: 'default event length',
      local: '30m',
      remote: '45m',
    });
    expect(
      describe(
        {path: ['allocations', alloc.id, 'done'], local: true, remote: false},
        data,
      ),
    ).toMatchObject({
      what: `Session on ${alloc.date.slice(8).replace(/^0/, '')} Oct of “${item.title}”`,
      field: 'done',
      local: 'Yes',
      remote: 'No',
    });
  });

  it('describes the work log', () => {
    const data = base();
    data.workLog = [
      create(pb.WorkSpanSchema, {
        id: 'w',
        date: '2026-10-13',
        start: '09:00',
        end: '17:00',
      }),
    ];
    expect(
      describe(
        {path: ['workLog', 'w', 'end'], local: '17:00', remote: '18:00'},
        data,
      ),
    ).toEqual({
      what: 'Work log on 13 Oct, 09:00 – 17:00',
      field: 'end',
      local: '17:00',
      remote: '18:00',
    });
    expect(
      describe({path: ['settings', 'workTarget'], local: 40, remote: 32}, data)
        .field,
    ).toBe('weekly work target');
    data.workLog.push(
      create(pb.WorkSpanSchema, {id: 'h', date: '2026-10-14', hours: 7.5}),
    );
    expect(
      describe({path: ['workLog', 'h', 'hours'], local: 7.5, remote: 8}, data),
    ).toMatchObject({what: 'Work log on 14 Oct, 7h 30m', field: 'hours'});
  });

  it('says every value in words, never as it’s stored', () => {
    const data = base();
    const [p, q] = data.projects;
    const item = data.items[0];
    const alloc = data.allocations[0];
    const event = data.events[0];
    const words = (path: string[], local: unknown, remote: unknown) => {
      const v = describe({path, local, remote}, data);
      return [v.field, v.local, v.remote];
    };
    const {WEEK, DAY} = pb.RecurrenceUnit;
    const task = ['items', item.id];
    expect(words([...task, 'projectId'], p.id, q.id)).toEqual([
      'project',
      p.name,
      q.name,
    ]);
    expect(words([...task, 'projectId'], 'gone', q.id)[1]).toBe(
      'A deleted project',
    );
    expect(words([...task, 'status'], 2, 3)).toEqual([
      'status',
      'In progress',
      'Done',
    ]);
    expect(words([...task, 'kind'], 2, 4)[1]).toBe('Assignment');
    expect(words([...task, 'estimateHours'], 8 / 3, 1.5)).toEqual([
      'estimate',
      '2h 40m',
      '1h 30m',
    ]);
    expect(
      words(['allocations', alloc.id, 'itemId'], item.id, 'gone').slice(1),
    ).toEqual([item.title, 'A deleted task']);
    const ev = ['events', event.id];
    expect(words([...ev, 'end'], '23:59', '20:00').slice(1)).toEqual([
      '00:00',
      '20:00',
    ]);
    expect(words([...ev, 'color'], 11, 0).slice(1)).toEqual([
      'Tomato',
      'Default',
    ]);
    expect(words([...ev, 'kind'], 0, 1).slice(1)).toEqual([
      'Event',
      'Reserved time',
    ]);
    expect(
      words(
        [...ev, 'recurrence'],
        create(pb.RecurrenceSchema, {unit: DAY, interval: 1}),
        undefined,
      ),
    ).toEqual(['repeat', 'Daily', 'Empty']);
    expect(words([...ev, 'recurrence', 'unit'], DAY, WEEK)).toEqual([
      'repeat › every',
      'Days',
      'Weeks',
    ]);
    expect(words(['projects', p.id, 'progressMode'], 1, 2).slice(1)).toEqual([
      'Items done',
      'Hours spent / estimate',
    ]);
    expect(words(['settings', 'weekStart'], 0, 1)).toEqual([
      'week starts on',
      'Sunday',
      'Monday',
    ]);
    expect(words(['settings', 'defaultCalendarView'], 2, 4).slice(1)).toEqual([
      '3 days',
      'Month',
    ]);
    expect(
      words(['settings', 'weekWorkTargets', '2026-10-12'], 40, 32),
    ).toEqual(['week’s work target › 12 Oct', '40h', '32h']);
    expect(
      words(['settings', 'dayCapacity', '2026-10-12', 'delta'], -1.5, 2),
    ).toEqual(['capacity › 12 Oct › adjustment', '−1h 30m', '+2h']);
    const rule = (from: string, adjustment: number) =>
      create(pb.CapacityRuleSchema, {from, adjustment});
    const first = rule('0000-01-01', 0);
    expect(
      words(
        ['settings', 'capacityRules'],
        [first, rule('2026-10-12', -3)],
        [first],
      ),
    ).toEqual(['capacity', '−3h a day from Mon, 12 Oct 2026', '±0h a day']);
  });

  it('names a project’s group, and an item’s group by its name', () => {
    const groups = [
      create(pb.ItemGroupSchema, {id: 'g', name: 'Classes'}),
      create(pb.ItemGroupSchema, {id: 'h', name: 'Labs'}),
    ];
    const b = edit(base(), d => d.projects[0].groups.push(...groups));
    const project = b.projects[0];
    const item = b.items.find(i => i.projectId === project.id)!;
    const local = edit(b, d => {
      d.projects[0].groups[0].name = 'Lectures';
      d.items.find(i => i.id === item.id)!.groupId = 'g';
    });
    const remote = edit(b, d => {
      d.projects[0].groups[0].name = 'Wykłady';
      d.items.find(i => i.id === item.id)!.groupId = 'h';
    });
    const {data, conflicts} = mergeData(b, local, remote);
    expect(conflicts.map(c => describe(c, data))).toEqual([
      {
        what: `Project “${project.name}” · group “Lectures”`,
        field: 'name',
        local: 'Lectures',
        remote: 'Wykłady',
      },
      {
        what: `Task “${item.title}”`,
        field: 'group',
        local: 'Lectures',
        remote: 'Labs',
      },
    ]);
    expect(
      describe(
        {path: ['items', item.id, 'groupId'], local: undefined, remote: 'x'},
        data,
      ),
    ).toMatchObject({local: 'No group', remote: 'A deleted group'});
    expect(
      describe(
        {
          path: ['projects', project.id, 'importGroupId'],
          local: 'h',
          remote: undefined,
        },
        data,
      ),
    ).toMatchObject({field: 'import group', local: 'Labs', remote: 'No group'});
  });
});

group('applyChoices', () => {
  it('keeps everything as merged when this device’s side is chosen', () => {
    const {data, conflicts} = conflicted();
    const choices = conflicts.map(conflict => ({
      conflict,
      side: keptSide(conflict),
    }));
    expect(applyChoices(data, choices)).toEqual({data, skipped: 0});
  });

  it('applies the other side, including clearing a field', () => {
    const {data, conflicts} = conflicted();
    const id = data.items[0].id;
    const out = applyChoices(
      data,
      conflicts
        .filter(c => c.path[0] === 'items')
        .map(conflict => ({conflict, side: 'remote' as const})),
    );
    expect(out.skipped).toBe(0);
    const item = out.data.items.find(i => i.id === id)!;
    expect(item.title).toBe('Remote title');
    expect('dueDate' in item).toBe(false);
    expect(out.data.items.length).toBe(data.items.length);
  });

  it('can confirm a deletion the merge undid', () => {
    const {b, data, conflicts} = conflicted();
    const ev = conflicts.find(c => c.path[0] === 'events')!;
    expect(keptSide(ev)).toBe('remote');
    const out = applyChoices(data, [{conflict: ev, side: 'local'}]);
    expect(out.data.events.some(e => e.id === b.events[0].id)).toBe(false);
    expect(out.data.events.length).toBe(b.events.length - 1);
  });

  it('never overwrites a value edited since the sync', () => {
    const {data, conflicts} = conflicted();
    const title = conflicts.find(c => c.path.at(-1) === 'title')!;
    const later = edit(data, d => (d.items[0].title = 'Typed afterwards'));
    const out = applyChoices(later, [{conflict: title, side: 'remote'}]);
    expect(out.skipped).toBe(1);
    expect(out.data.items[0].title).toBe('Typed afterwards');
  });

  it('deleting a project also deletes its tasks and sessions', () => {
    const b = base();
    const project = b.projects.find(p =>
      b.items.some(
        i => i.projectId === p.id && b.allocations.some(a => a.itemId === i.id),
      ),
    )!;
    const local = edit(b, d => {
      d.projects = d.projects.filter(p => p.id !== project.id);
    });
    const remote = edit(b, d => {
      d.projects.find(p => p.id === project.id)!.name = 'Renamed there';
    });
    const {data, conflicts} = mergeData(b, local, remote);
    expect(data.items.some(i => i.projectId === project.id)).toBe(true);
    const c = conflicts.find(x => x.path[0] === 'projects')!;
    const out = applyChoices(data, [{conflict: c, side: 'local'}]);
    expect(out.data.projects.some(p => p.id === project.id)).toBe(false);
    expect(out.data.items.some(i => i.projectId === project.id)).toBe(false);
    const items = new Set(data.items.map(i => i.id));
    expect(
      out.data.allocations.every(a => items.has(a.itemId)) &&
        out.data.allocations.length < data.allocations.length,
    ).toBe(true);
  });
});
