/**
 * @fileoverview What a week asks for: the hours each project needs in it (as
 * on the long-term plan), the tasks to spend them on, and how much of the
 * week they fill.
 */

import {addDays} from './dates';
import {horizon, usualHours} from './horizon';
import {isPick} from './picks';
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
import {weekCapacity} from './week_capacity';

type PlanData = Pick<AppData, 'items' | 'allocations' | 'projects'>;

/** A task of a project in a week. */
export interface WeekTask {
  item: Item;
  /** Its sessions in the week, done or still to do, in date order. */
  sessions: Allocation[];
  /** What's picked of it for the week, with no day yet. */
  picks: Allocation[];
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
  /** The rest of the backlog, with the hours that aren't picked yet. */
  others: Unplanned[];
}

/** A task with time to plan: the hours of its estimate, or none without one. */
interface Unplanned {
  item: Item;
  remaining?: number;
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
  const picks = allocationsByItem({
    allocations: data.allocations.filter(a => a.date >= today && isPick(a)),
  });
  // What has neither a day nor a week.
  const backlog = backlogItems(data, today).flatMap(
    ({item, remaining}): Unplanned[] => {
      const picked = picks.get(item.id);
      if (!picked) return [{item, remaining}];
      const left = (remaining ?? 0) - plannedHours(picked);
      return left > 0 ? [{item, remaining: left}] : [];
    },
  );
  if (end < today) return {need: 0, projects: [], others: backlog};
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
        ? (remaining ??
          (byItem.has(item.id) ? 0 : defaultAllocationHours(undefined)))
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
        sessions: (byItem.get(item.id) ?? [])
          .filter(a => !isPick(a))
          .sort((a, b) =>
            (a.date + (a.start ?? '~')).localeCompare(
              b.date + (b.start ?? '~'),
            ),
          ),
        picks: (byItem.get(item.id) ?? []).filter(isPick),
        ask: asks.get(item.id) ?? 0,
        left: backlog.find(b => b.item === item)?.remaining,
      }));
    const dueNow = !!row.due[0] && row.due[0].dueDate! <= end;
    return {week: {project, need, has, tasks}, dueNow};
  });
  const asking = projects
    .filter(p => p.week.tasks.length > 0)
    .sort(
      (a, b) =>
        Number(b.dueNow) - Number(a.dueNow) || b.week.need - a.week.need,
    )
    .map(p => p.week);
  const listed = new Set(asking.flatMap(p => p.tasks.map(t => t.item)));
  return {
    need: total,
    projects: asking,
    others: backlog.filter(b => !listed.has(b.item)),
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
  /** Those among them that have no day yet. */
  picked: number;
  /** The hours there are for it; unset for a past week with no usual hours. */
  room?: number;
  /** Whether that's your own number, what you usually do, or the free time. */
  by: 'own' | 'usual' | 'free';
  /** Why the week differs from others. */
  note?: string;
}

/**
 * The week's hours against your own number for it. Without one, against the
 * hours you usually spend in a week, or, when that's less, the ones the
 * calendar leaves: `free` is the capacity of its days from today on.
 */
export function weekLoad(
  {allocations, settings}: Pick<AppData, 'allocations' | 'settings'>,
  today: ISODate,
  week: ISODate,
  free: number,
): WeekLoad {
  const sessions = sessionsIn(allocations, week, today);
  const hours = hoursOf(sessions);
  const picked = plannedHours(sessions.filter(isPick));
  const capacity = weekCapacity(settings, week, usualHours(allocations, today));
  const {hours: room, note} = capacity;
  if (capacity.own) return {hours, picked, room, by: 'own', note};
  if (addDays(week, 6) < today) return {hours, picked, room, by: 'usual', note};
  const possible = actualHours(sessions) + free;
  return room !== undefined && room <= possible
    ? {hours, picked, room, by: 'usual', note}
    : {hours, picked, room: possible, by: 'free', note};
}
