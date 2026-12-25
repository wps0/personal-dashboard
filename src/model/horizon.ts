/**
 * @fileoverview The long-term plan: the hours each project needs in the
 * coming weeks, and how they compare with the hours you usually spend.
 */

import {PLAN_PACE_WEEKS, PLAN_WAIT_DAYS} from '../config';
import {
  MONDAY,
  addDays,
  daysBetween,
  shortDate,
  startOfWeek,
  toISODate,
} from './dates';
import {actualHours, allocationsByItem, isItemDone} from './selectors';
import type {
  Allocation,
  AppData,
  Area,
  ISODate,
  Item,
  Project,
  Settings,
} from './types';

/** A task's hours in each of the weeks asked for. */
export interface TaskWeeks {
  item: Item;
  weeks: number[];
  /** Of them, those in sessions, done or to come. */
  planned: number[];
}

/** A project's row in the plan. */
export interface PlanRow {
  project: Project;
  start: ISODate;
  /** Its due date, else its last task's; unset with neither. */
  end?: ISODate;
  /** Hours spent, and still needed. */
  spent: number;
  left: number;
  /** Hours needed in each of the weeks asked for. */
  weeks: number[];
  /** Of them, those in sessions, done or to come. */
  planned: number[];
  /** The tasks they are for. */
  tasks: TaskWeeks[];
  /** Its open tasks with a due date, soonest first. */
  due: Item[];
  /** Open tasks with no estimate, so not in the hours. */
  unestimated: number;
  /** Hours of tasks with no date to finish by: in `left`, but in no week. */
  undated: number;
}

const earlier = (a: ISODate, b: ISODate) => (a < b ? a : b);
const later = (a: ISODate, b: ISODate) => (a > b ? a : b);

/** The Mondays of `n` weeks from `from`. */
function mondays(from: ISODate, n: number): ISODate[] {
  return Array.from({length: n}, (_, i) => addDays(from, i * 7));
}

/**
 * Shares `hours` out over weeks that already hold `given`, the emptiest
 * first, so that they end up as even as they can be.
 */
export function spread(given: readonly number[], hours: number): number[] {
  const sorted = [...given].sort((a, b) => a - b);
  let sum = 0;
  let level = 0;
  for (const [i, g] of sorted.entries()) {
    sum += g;
    level = (sum + hours) / (i + 1);
    if (i + 1 === sorted.length || level <= sorted[i + 1]) break;
  }
  return given.map(g => Math.max(0, level - g));
}

/**
 * A task's hours by week. Sessions count in their week, done ones with the
 * hours they took; what's left goes evenly to the weeks from `start`'s (at
 * the earliest `today`'s) to `end`'s, or all of it to the last one.
 */
function weeksOf(
  item: Item,
  sessions: readonly Allocation[],
  start: ISODate,
  end: ISODate | undefined,
  today: ISODate,
): {
  weeks: Map<ISODate, number>;
  /** Of `weeks`, the hours in sessions. */
  planned: Map<ISODate, number>;
  left: number;
  undated: number;
} {
  const thisWeek = startOfWeek(today, MONDAY);
  const weeks = new Map<ISODate, number>();
  const add = (week: ISODate, hours: number) =>
    weeks.set(week, (weeks.get(week) ?? 0) + hours);
  let planned = 0;
  for (const s of sessions) {
    if (s.done) {
      if (s.date >= thisWeek)
        add(startOfWeek(s.date, MONDAY), actualHours([s]));
    } else if (!isItemDone(item) && s.date >= today) {
      planned += s.plannedHours;
      add(startOfWeek(s.date, MONDAY), s.plannedHours);
    }
  }
  const inSessions = new Map(weeks);
  if (isItemDone(item))
    return {weeks, planned: inSessions, left: 0, undated: 0};
  const rest = Math.max(
    0,
    (item.estimateHours ?? 0) - actualHours([...sessions]) - planned,
  );
  const left = planned + rest;
  if (!rest || !end) return {weeks, planned: inSessions, left, undated: rest};
  const last = later(thisWeek, startOfWeek(end, MONDAY));
  const first = earlier(last, later(thisWeek, startOfWeek(start, MONDAY)));
  const open = mondays(first, daysBetween(first, last) / 7 + 1);
  spread(
    open.map(w => weeks.get(w) ?? 0),
    rest,
  ).forEach((h, i) => add(open[i], h));
  return {weeks, planned: inSessions, left, undated: 0};
}

/**
 * The projects with something still to do, and the hours they need in each
 * of `n` weeks from the Monday `from`.
 */
export function horizon(
  data: Pick<AppData, 'projects' | 'items' | 'allocations'>,
  today: ISODate,
  from: ISODate,
  n: number,
): PlanRow[] {
  const sessions = allocationsByItem(data);
  const shown = mondays(from, n);
  return data.projects.flatMap(project => {
    const items = data.items.filter(i => i.projectId === project.id);
    const open = items.filter(i => !isItemDone(i));
    const ahead = project.dueDate !== undefined && project.dueDate >= today;
    if (project.archived || (!open.length && !ahead)) return [];
    const due = open
      .filter(i => i.dueDate)
      .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
    const end = project.dueDate ?? due.at(-1)?.dueDate;
    const start = startOf(project, today);
    const weeks = new Array<number>(n).fill(0);
    const planned = new Array<number>(n).fill(0);
    const tasks: TaskWeeks[] = [];
    let spent = 0;
    let left = 0;
    let undated = 0;
    for (const item of items) {
      const own = sessions.get(item.id) ?? [];
      const needs = weeksOf(item, own, start, item.dueDate ?? end, today);
      spent += actualHours(own);
      left += needs.left;
      undated += needs.undated;
      const task = {
        item,
        weeks: shown.map(w => needs.weeks.get(w) ?? 0),
        planned: shown.map(w => needs.planned.get(w) ?? 0),
      };
      if (task.weeks.some(h => h > 0)) tasks.push(task);
      task.weeks.forEach((h, i) => (weeks[i] += h));
      task.planned.forEach((h, i) => (planned[i] += h));
    }
    return [
      {
        project,
        start,
        end,
        spent,
        left,
        weeks,
        planned,
        tasks,
        due,
        unestimated: open.filter(i => i.estimateHours === undefined).length,
        undated,
      },
    ];
  });
}

/** Its start date, else the day it was created. */
function startOf(project: Project, today: ISODate): ISODate {
  if (project.startDate) return project.startDate;
  const made = new Date(project.createdAt);
  if (isNaN(made.getTime())) return today;
  const day = toISODate(made);
  return day < today ? day : today;
}

/**
 * What a too full week can do without: the projects with nothing due soon
 * after it, and the hours it gains if they start the week after.
 */
export function canWait(
  data: Pick<AppData, 'projects' | 'items' | 'allocations'>,
  today: ISODate,
  week: ISODate,
): {project: Project; saved: number}[] {
  const soon = addDays(week, PLAN_WAIT_DAYS);
  return horizon(data, today, week, 1)
    .filter(
      r => r.end && r.end > soon && !(r.due[0] && r.due[0].dueDate! <= soon),
    )
    .map(({project, weeks}) => {
      const waiting = {...project, startDate: addDays(week, 7)};
      const [row] = horizon({...data, projects: [waiting]}, today, week, 1);
      return {project, saved: weeks[0] - row.weeks[0]};
    })
    .filter(w => w.saved >= 0.5)
    .sort((a, b) => b.saved - a.saved);
}

/**
 * How many weeks a project is behind an even pace from its start to its end;
 * 0 when it keeps up.
 */
export function weeksBehind(row: PlanRow, today: ISODate): number {
  const {start, end, spent, left} = row;
  if (!end || start >= today || !left) return 0;
  const length = Math.max(1, daysBetween(start, end));
  const gone = Math.min(1, daysBetween(start, today) / length);
  const behind = (gone - spent / (spent + left)) * length;
  return Math.max(0, Math.round(behind / 7));
}

/** A week gone by, and the hours spent on tasks in it. */
export interface PastWeek {
  start: ISODate;
  hours: number;
}

/**
 * The weeks the capacity comes from: the last PLAN_PACE_WEEKS full ones, or
 * those since the first session. Empty with none.
 */
export function pastWeeks(
  allocations: readonly Allocation[],
  today: ISODate,
): PastWeek[] {
  const thisWeek = startOfWeek(today, MONDAY);
  const from = addDays(thisWeek, -7 * PLAN_PACE_WEEKS);
  const past = allocations.filter(
    a => a.done && a.date >= from && a.date < thisWeek,
  );
  if (!past.length) return [];
  const first = startOfWeek(
    past.reduce((d, a) => (a.date < d ? a.date : d), thisWeek),
    MONDAY,
  );
  return mondays(first, daysBetween(first, thisWeek) / 7).map(start => ({
    start,
    hours: actualHours(
      past.filter(a => a.date >= start && a.date < addDays(start, 7)),
    ),
  }));
}

/** The hours a week you usually spend on tasks: the average of `pastWeeks`. */
export function usualHours(
  allocations: readonly Allocation[],
  today: ISODate,
): number | undefined {
  const past = pastWeeks(allocations, today);
  if (!past.length) return undefined;
  return Math.round(past.reduce((sum, w) => sum + w.hours, 0) / past.length);
}

/** A week of the plan, over all the areas counted. */
export interface PlanWeek {
  start: ISODate;
  /** In the areas' order. */
  byArea: {area: Area; hours: number}[];
  need: number;
  /** The hours there are for it; unset while unknown. */
  capacity?: number;
  /** Why it differs from other weeks. */
  note?: string;
  /** Hours over the capacity; 0 under half an hour. */
  over: number;
}

/** `own` holds the weeks with a capacity or a note of their own. */
export function planWeeks(
  rows: readonly PlanRow[],
  areas: readonly Area[],
  from: ISODate,
  n: number,
  capacity: number | undefined,
  own: Settings['weekCapacity'] = {},
): PlanWeek[] {
  return mondays(from, n).map((start, i) => {
    const byArea = areas.map(area => ({
      area,
      hours: rows
        .filter(r => r.project.areaId === area.id)
        .reduce((sum, r) => sum + r.weeks[i], 0),
    }));
    const need = byArea.reduce((sum, a) => sum + a.hours, 0);
    const room = own[start]?.hours ?? capacity;
    const over = room === undefined ? 0 : need - room;
    return {
      start,
      byArea,
      need,
      capacity: room,
      note: own[start]?.note.trim() || undefined,
      over: over > 0.5 ? over : 0,
    };
  });
}

const hours = (x: number) => `${Math.round(x)}h`;

/** What the plan comes to, in a sentence and what to add to it. */
export function planSummary(
  weeks: readonly PlanWeek[],
  today: ISODate,
): {main: string; rest: string} {
  const top = weeks.reduce((a, b) => (b.need > a.need ? b : a));
  if (!top.need)
    return {
      main: 'No hours to plan yet.',
      rest: 'Give tasks an estimate and a due date, and the weeks up to it fill up here.',
    };
  if (weeks.some(w => w.capacity === undefined))
    return {
      main: `The busiest week is ${shortDate(top.start)}, with ${hours(top.need)}.`,
      rest: 'Your capacity shows once you’ve checked off sessions for a week, or set it yourself.',
    };
  const over = weeks.filter(w => w.over);
  if (!over.length)
    return {
      main: 'Your plans fit.',
      rest: `The busiest week is ${shortDate(top.start)}, with ${hours(top.need)} of a ${hours(top.capacity!)} capacity.`,
    };
  const first = weeks.indexOf(over[0]);
  let end = first;
  while (weeks[end + 1]?.over) end++;
  const run = weeks.slice(first, end + 1);
  const later = over.slice(run.length);
  const also =
    later.length === 0
      ? ''
      : later.length === 1
        ? `The week of ${shortDate(later[0].start)} is too full as well, by ${hours(later[0].over)}.`
        : `${later.length} later weeks are too full as well.`;
  if (run.length === 1)
    return {
      main: `The week of ${shortDate(run[0].start)} needs ${hours(run[0].need)}. Its capacity is ${hours(run[0].capacity!)}.`,
      rest: also,
    };
  const total = (f: (w: PlanWeek) => number) =>
    run.reduce((sum, w) => sum + f(w), 0);
  const until = shortDate(addDays(run.at(-1)!.start, 6));
  const when =
    run[0].start <= today
      ? `Until ${until}`
      : `From ${shortDate(run[0].start)} to ${until}`;
  const room = hours(total(w => w.capacity!) / run.length);
  const even = run.every(w => hours(w.capacity!) === room);
  return {
    main: `${when} your plans need ${hours(total(w => w.need) / run.length)} a week. Your capacity is ${room}${even ? '' : ' on average'}.`,
    rest: `That’s ${hours(total(w => w.over))} overallocated in all. ${also}`.trim(),
  };
}
