import {daysBetween} from './dates';
import {isPick} from './picks';
import {
  ItemStatus,
  ProgressMode,
  type Allocation,
  type AppData,
  type ISODate,
  type Item,
  type ItemGroup,
  type Project,
} from './types';

/** The slices planning selectors need; lets callers memoize on just these. */
type PlanData = Pick<AppData, 'items' | 'allocations' | 'projects'>;

export function isItemDone(item: Item): boolean {
  return item.status === ItemStatus.DONE;
}

/** The id of the item's group among its project's `groups`; '' for none, also when its group is gone. */
export function groupIdOf(item: Item, groups: ItemGroup[]): string {
  return groups.find(g => g.id === item.groupId)?.id ?? '';
}

/** The group a project's imports go into by default: the last one used, if it still exists. */
export function importGroup(project: Project): ItemGroup | undefined {
  return project.groups.find(g => g.id === project.importGroupId);
}

export function plannedHours(allocs: Allocation[]): number {
  return allocs.reduce((s, a) => s + a.plannedHours, 0);
}

export function actualHours(allocs: Allocation[]): number {
  return allocs.reduce(
    (s, a) => s + (a.done ? (a.actualHours ?? a.plannedHours) : 0),
    0,
  );
}

/**
 * Hours given to a task so far: spent on done sessions, planned on open ones.
 * Missed sessions count as planned: they wait in the overdue tray.
 */
export function committedHours(allocs: Allocation[]): number {
  return allocs.reduce(
    (s, a) => s + (a.done ? (a.actualHours ?? a.plannedHours) : a.plannedHours),
    0,
  );
}

/**
 * A task's hours as parts of its estimate: spent (done sessions), planned
 * (open ones, missed included), and with an estimate what's not planned yet,
 * or how far spent and planned go over it. They add up to the estimate.
 */
export function hoursBreakdown(
  estimate: number | undefined,
  allocs: Allocation[],
): {spent: number; planned: number; unplanned?: number; over?: number} {
  const spent = actualHours(allocs);
  const planned = committedHours(allocs) - spent;
  if (estimate == null) return {spent, planned};
  // In whole minutes, as lengths are.
  const left = Math.round((estimate - spent - planned) * 60) / 60;
  return {
    spent,
    planned,
    unplanned: Math.max(0, left),
    over: Math.max(0, -left),
  };
}

export function allocationsByItem(
  data: Pick<AppData, 'allocations'>,
): Map<string, Allocation[]> {
  const m = new Map<string, Allocation[]>();
  for (const a of data.allocations) {
    const list = m.get(a.itemId);
    if (list) list.push(a);
    else m.set(a.itemId, [a]);
  }
  return m;
}

export interface ProjectStats {
  /** 0–100. */
  percent: number;
  done: number;
  total: number;
  next?: {title: string; date: ISODate};
}

export function projectStats(
  project: Project,
  items: Item[],
  allocs: Map<string, Allocation[]>,
): ProjectStats {
  const own = items.filter(i => i.projectId === project.id);
  const done = own.filter(isItemDone).length;
  const total = own.length;

  let percent: number;
  switch (project.progressMode) {
    case ProgressMode.MANUAL:
      percent = project.manualProgress;
      break;
    case ProgressMode.HOURS: {
      // Hours spent over the project's size: a done task's size is the
      // hours it took; an open one's, its estimate, or the hours spent once
      // past it.
      let spent = 0;
      let size = 0;
      for (const i of own) {
        const hours = actualHours(allocs.get(i.id) ?? []);
        spent += hours;
        size += isItemDone(i) ? hours : Math.max(hours, i.estimateHours ?? 0);
      }
      percent = size > 0 ? (spent / size) * 100 : 0;
      break;
    }
    default:
      // Checklist, and any mode this version doesn't know.
      percent = total > 0 ? (done / total) * 100 : 0;
  }
  percent = Math.max(0, Math.min(100, Math.round(percent)));

  // Next deadline: the earliest due date among open items, or the project's own.
  let next: ProjectStats['next'];
  for (const i of own) {
    if (i.dueDate && !isItemDone(i) && (!next || i.dueDate < next.date)) {
      next = {title: i.title, date: i.dueDate};
    }
  }
  if (
    project.dueDate &&
    (!next || project.dueDate < next.date) &&
    percent < 100
  ) {
    next = {title: project.name, date: project.dueDate};
  }
  return {percent, done, total, next};
}

export type Urgency = 'overdue' | 'soon' | 'near' | 'far';

export function urgency(due: ISODate, today: ISODate): Urgency {
  const n = daysBetween(today, due);
  if (n < 0) return 'overdue';
  if (n <= 3) return 'soon';
  if (n <= 7) return 'near';
  return 'far';
}

/**
 * Open items that still need time on the plan:
 * - with an estimate: hours spent (done slices) + planned (open slices) < estimate;
 * - without an estimate: no open or upcoming allocation.
 * Hours picked for a week still need a day, so they don't count as planned.
 * Sorted by {@link compareItems}.
 */
export function backlogItems(
  data: PlanData,
  today: ISODate,
): {item: Item; remaining?: number}[] {
  const allocs = allocationsByItem(data);
  const activeProjects = new Set(
    data.projects.filter(p => !p.archived).map(p => p.id),
  );
  const out: {item: Item; remaining?: number}[] = [];
  for (const item of data.items) {
    if (isItemDone(item) || !activeProjects.has(item.projectId)) continue;
    const list = (allocs.get(item.id) ?? []).filter(
      a => a.date < today || !isPick(a),
    );
    if (item.estimateHours != null && item.estimateHours > 0) {
      const remaining = hoursBreakdown(item.estimateHours, list).unplanned;
      if (remaining) out.push({item, remaining});
    } else if (!list.some(a => a.date >= today || !a.done)) {
      out.push({item});
    }
  }
  out.sort((a, b) => compareItems(a.item, b.item));
  return out;
}

/** Allocations on past days that weren't checked off, for items still open. */
export function missedAllocations(
  data: PlanData,
  today: ISODate,
): Allocation[] {
  const items = new Map(data.items.map(i => [i.id, i]));
  return data.allocations
    .filter(a => {
      const item = items.get(a.itemId);
      return a.date < today && !a.done && item && !isItemDone(item);
    })
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * Tasks due on each of `days`, for the calendar, sorted by
 * {@link compareItems}. Done tasks stay (a past day still shows what was
 * due); tasks of archived projects and of hidden areas are left out.
 */
export function dueByDay(
  days: ISODate[],
  data: Pick<AppData, 'items' | 'projects'>,
  hiddenAreas: readonly string[] = [],
): Map<ISODate, Item[]> {
  const m = new Map<ISODate, Item[]>(days.map(d => [d, []]));
  const shown = new Set(
    data.projects
      .filter(p => !p.archived && !hiddenAreas.includes(p.areaId))
      .map(p => p.id),
  );
  for (const item of data.items)
    if (item.dueDate && shown.has(item.projectId))
      m.get(item.dueDate)?.push(item);
  for (const list of m.values()) list.sort(compareItems);
  return m;
}

/** Lower case without diacritics, so "zlozonosc" finds "Złożoność". */
function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase();
}

/**
 * Tasks of active projects to plan time for. Without a query, the backlog
 * (tasks that still need time, see {@link backlogItems}); with one, every
 * task whose title or project name contains it, ignoring case and
 * diacritics: the open ones, then the done ones (time can be put on a task
 * after it's done), each sorted by {@link compareItems}.
 */
export function findTasks(
  data: PlanData,
  query: string,
  today: ISODate,
  limit = 50,
): Item[] {
  const q = fold(query.trim());
  if (!q)
    return backlogItems(data, today)
      .slice(0, limit)
      .map(b => b.item);
  const projects = new Map(
    data.projects.filter(p => !p.archived).map(p => [p.id, p]),
  );
  return data.items
    .filter(i => {
      const p = projects.get(i.projectId);
      return p && (fold(i.title).includes(q) || fold(p.name).includes(q));
    })
    .sort(
      (a, b) =>
        Number(isItemDone(a)) - Number(isItemDone(b)) || compareItems(a, b),
    )
    .slice(0, limit);
}

/** Default hours for a new allocation dropped from the backlog. */
export function defaultAllocationHours(remaining: number | undefined): number {
  if (remaining == null) return 1;
  return Math.min(remaining, 2);
}

/** The hours a session gets on a day: of a pick, up to the usual length. */
export function hoursOnDay(a: Allocation): number {
  return isPick(a) ? defaultAllocationHours(a.plannedHours) : a.plannedHours;
}

/** Due date (undated last), then class date, then title with numeric awareness ("Lecture 2" < "Lecture 10"). */
export function compareItems(a: Item, b: Item): number {
  const da = a.dueDate ?? '9999';
  const db = b.dueDate ?? '9999';
  if (da !== db) return da < db ? -1 : 1;
  const ha = a.heldOn ?? '9999';
  const hb = b.heldOn ?? '9999';
  if (ha !== hb) return ha < hb ? -1 : 1;
  return a.title.localeCompare(b.title, undefined, {numeric: true});
}

/** Open items first and done ones last, each in {@link compareItems} order. */
export function compareOpenFirst(a: Item, b: Item): number {
  return Number(isItemDone(a)) - Number(isItemDone(b)) || compareItems(a, b);
}

const STATUS_LABEL: Record<ItemStatus, string> = {
  [ItemStatus.UNSPECIFIED]: 'Unknown',
  [ItemStatus.TODO]: 'To do',
  [ItemStatus.DOING]: 'In progress',
  [ItemStatus.DONE]: 'Done',
};

/** How a status reads in the UI. */
export function statusLabel(status: ItemStatus): string {
  return STATUS_LABEL[status] ?? 'Unknown';
}
