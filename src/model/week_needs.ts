/**
 * @fileoverview What a week asks for: the hours each project needs in it (as
 * on the long-term plan), the tasks to spend them on, and how much of the
 * week they fill.
 */

import {addDays} from './dates';
import {horizon, usualHours} from './horizon';
import {
  actualHours,
  allocationsByItem,
  backlogItems,
  compareItems,
  defaultAllocationHours,
  isItemDone,
  plannedHours,
} from './selectors';
import type {Allocation, AppData, ISODate, Item, Project} from './types';

type PlanData = Pick<AppData, 'items' | 'allocations' | 'projects'>;

/** A task of a project in a week. */
export interface WeekTask {
  item: Item;
  /** Its sessions in the week, done or still to do, in date order. */
  sessions: Allocation[];
  /** Hours to add to it for what the project still needs; 0 for none. */
  ask: number;
  /** Hours of its estimate not planned yet; unset without one. */
  left?: number;
}

/** A project in a week. */
export interface ProjectWeek {
  project: Project;
  /** Hours the week needs, whatever is planned in it already. */
  need: number;
  /** Hours done and planned in it. */
  has: number;
  tasks: WeekTask[];
}

export interface WeekNeeds {
  /** Hours needed over all projects. */
  need: number;
  /** What's due first, then by the hours needed. */
  projects: ProjectWeek[];
}

const toHalfHour = (hours: number) => Math.round(hours * 2) / 2;

/** A week's sessions, without the ones missed in it. */
function sessionsIn(
  allocations: readonly Allocation[],
  week: ISODate,
  today: ISODate,
): Allocation[] {
  const end = addDays(week, 6);
  return allocations.filter(
    a => a.date >= week && a.date <= end && (a.done || a.date >= today),
  );
}

/**
 * What the week starting on the Monday `week` asks for. A project's hours are
 * its even share on the long-term plan, plus what was due before the week and
 * isn't planned. They go to its tasks in the order they're due.
 */
export function weekNeeds(
  data: PlanData,
  today: ISODate,
  week: ISODate,
): WeekNeeds {
  const end = addDays(week, 6);
  if (end < today) return {need: 0, projects: []};
  const inWeek = sessionsIn(data.allocations, week, today);
  // The need stays the same while the week is being planned: count it as if
  // nothing were.
  const open = new Set(inWeek.filter(a => !a.done));
  const unplanned = {
    ...data,
    allocations: data.allocations.filter(a => !open.has(a)),
  };
  const late = new Map<string, number>();
  for (const {item, remaining} of backlogItems(unplanned, today))
    if (item.dueDate && item.dueDate < week && week > today)
      late.set(
        item.projectId,
        (late.get(item.projectId) ?? 0) + (remaining ?? 0),
      );

  const byItem = allocationsByItem({allocations: inWeek});
  const backlog = backlogItems(data, today);
  let total = 0;
  const projects = horizon(unplanned, today, week, 1).map(row => {
    const {project} = row;
    const exact = row.weeks[0] + (late.get(project.id) ?? 0);
    total += exact;
    const need = toHalfHour(exact);
    const own = data.items.filter(i => i.projectId === project.id);
    const has = own.reduce((sum, i) => sum + hoursOf(byItem.get(i.id)), 0);
    const asks = new Map<string, number>();
    let short = need - has;
    for (const {item, remaining} of backlog) {
      if (item.projectId !== project.id) continue;
      const due = item.dueDate !== undefined && item.dueDate <= end;
      const ask = due
        ? (remaining ?? defaultAllocationHours(undefined))
        : Math.min(remaining ?? 0, Math.max(0, toHalfHour(short)));
      if (!ask) continue;
      asks.set(item.id, ask);
      short -= ask;
    }
    const tasks = own
      .filter(i => asks.has(i.id) || (byItem.has(i.id) && !isItemDone(i)))
      .sort(compareItems)
      .map(item => ({
        item,
        sessions: (byItem.get(item.id) ?? []).sort((a, b) =>
          (a.date + (a.start ?? '~')).localeCompare(b.date + (b.start ?? '~')),
        ),
        ask: asks.get(item.id) ?? 0,
        left: backlog.find(b => b.item === item)?.remaining,
      }));
    const dueNow = !!row.due[0] && row.due[0].dueDate! <= end;
    return {week: {project, need, has, tasks}, dueNow};
  });
  return {
    need: total,
    projects: projects
      .filter(p => p.week.tasks.length > 0)
      .sort(
        (a, b) =>
          Number(b.dueNow) - Number(a.dueNow) || b.week.need - a.week.need,
      )
      .map(p => p.week),
  };
}

/** Hours of done sessions (what they took) and open ones (as planned). */
function hoursOf(sessions: Allocation[] = []): number {
  return actualHours(sessions) + plannedHours(sessions.filter(a => !a.done));
}

/** How full a week is. */
export interface WeekLoad {
  /** Hours done and planned in it; missed sessions don't count. */
  hours: number;
  /** The hours there are for it; unset for a past week with no usual hours. */
  room?: number;
  /** Whether that's what you usually do, or the calendar's free time. */
  by: 'usual' | 'free';
}

/**
 * The week's hours against the ones you usually spend in a week, or, when
 * that's less, the ones the calendar leaves: `free` is the capacity of its
 * days from today on.
 */
export function weekLoad(
  allocations: readonly Allocation[],
  today: ISODate,
  week: ISODate,
  free: number,
): WeekLoad {
  const sessions = sessionsIn(allocations, week, today);
  const hours = hoursOf(sessions);
  const usual = usualHours(allocations, today);
  if (addDays(week, 6) < today) return {hours, room: usual, by: 'usual'};
  const possible = actualHours(sessions) + free;
  return usual !== undefined && usual <= possible
    ? {hours, room: usual, by: 'usual'}
    : {hours, room: possible, by: 'free'};
}
