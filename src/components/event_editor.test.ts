import {create} from '@bufbuild/protobuf';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import * as pb from '../gen/dashboard/data_pb';
import {emptyData, EventColor, type CalendarEvent} from '../model/types';
import {useStore} from '../store';
import type {Draft} from '../ui';
import {cantBecome, saveDraft, switchMode} from './event_editor';

const DRAFT: Draft = {
  mode: 'task',
  date: '2026-10-14',
  start: '22:00',
  end: '23:59',
  allDay: false,
  title: 'Report',
  notes: '',
  color: EventColor.UNSPECIFIED,
  projectId: 'p1',
};

const data = () => useStore.getState().data;

beforeEach(() => {
  vi.stubGlobal('window', {setTimeout: () => 0});
  const d = emptyData();
  d.projects.push(create(pb.ProjectSchema, {id: 'p1', name: 'Databases'}));
  useStore.getState().replaceAll(d);
});

describe('the create card', () => {
  it('plans a task until midnight at its whole length', () => {
    expect(saveDraft(DRAFT)).toBe(true);
    expect(data().items[0].estimateHours).toBe(2);
    expect(data().allocations[0]).toMatchObject({
      start: '22:00',
      plannedHours: 2,
    });
  });

  it('plans time for a task until midnight at its whole length', () => {
    saveDraft(DRAFT);
    const itemId = data().items[0].id;
    expect(saveDraft({...DRAFT, mode: 'block', itemId})).toBe(true);
    expect(data().allocations[1].plannedHours).toBe(2);
  });

  it('ends reserved time past midnight at midnight once it’s something else', () => {
    const sleep: Draft = {
      ...DRAFT,
      mode: 'reserved',
      start: '23:00',
      end: '07:00',
    };
    for (const mode of ['event', 'block', 'task'] as const)
      expect(switchMode(sleep, mode).end).toBe('23:59');
    expect(switchMode({...sleep, end: '23:30'}, 'task').end).toBeUndefined();

    saveDraft({...sleep, ...switchMode(sleep, 'task')});
    expect(data().allocations[0].plannedHours).toBe(1);
  });
});

describe('an event’s card', () => {
  it('keeps reserved time past midnight from becoming an event', () => {
    const e = (end: string) =>
      create(pb.CalendarEventSchema, {
        id: 'e1',
        date: '2026-10-14',
        start: '23:00',
        end,
        kind: pb.EventKind.RESERVED,
      }) as CalendarEvent;
    expect(cantBecome(e('07:00'), 'event')).toMatch(/past midnight/);
    expect(cantBecome(e('23:59'), 'event')).toBeUndefined();
  });
});
