/** @fileoverview Prototype (not for merging): the hours the coming weeks need. */

import {addDays, daysBetween, startOfWeek} from './dates';
import {actualHours, allocationsByItem, isItemDone} from './selectors';
import {
  ItemKind,
  type AppData,
  type ISODate,
  type Item,
  type Project,
} from './types';

export interface Dates {
  start?: ISODate;
  due?: ISODate;
}

export interface Milestone {
  id: string;
  title: string;
  date: ISODate;
  exam: boolean;
  done: boolean;
}

export interface Row {
  project: Project;
  start: ISODate;
  due?: ISODate;
  /** Hours spent, and still needed. */
  spent: number;
  left: number;
  /** Hours needed in each week. */
  weeks: number[];
  milestones: Milestone[];
  /** Open tasks with no estimate: their hours are unknown. */
  unknown: number;
}

/** Hours an open task still needs. */
function leftOf(item: Item, spent: number): number {
  return Math.max(0, (item.estimateHours ?? 0) - spent);
}

/**
 * Each project's needs week by week: sessions already planned count in
 * their week, the rest is spread evenly up to the task's deadline (else the
 * project's), from the project's start or this week.
 */
export function horizon(
  data: AppData,
  today: ISODate,
  from: ISODate,
  n: number,
  dates: Record<string, Dates>,
): Row[] {
  const allocs = allocationsByItem(data);
  const thisWeek = startOfWeek(today, 1);
  const weekOf = (d: ISODate) => Math.floor(daysBetween(from, d) / 7);
  return data.projects
    .filter(p => !p.archived)
    .map(project => {
      const own = data.items.filter(i => i.projectId === project.id);
      const moved = dates[project.id] ?? {};
      const due = moved.due ?? project.dueDate;
      const start = moved.start ?? project.createdAt.slice(0, 10);
      const weeks = new Array<number>(n).fill(0);
      let spent = 0;
      let left = 0;
      let unknown = 0;
      for (const i of own) {
        const list = allocs.get(i.id) ?? [];
        const done = actualHours(list);
        spent += done;
        if (isItemDone(i)) continue;
        if (i.estimateHours == null) unknown++;
        let rest = leftOf(i, done);
        left += rest;
        for (const a of list) {
          if (a.done || a.date < today) continue;
          const w = weekOf(a.date);
          const h = Math.min(rest, a.plannedHours);
          if (w >= 0 && w < n) weeks[w] += h;
          rest -= h;
        }
        const end = i.dueDate ?? due;
        if (!end || rest <= 0) continue;
        const first = start > thisWeek ? startOfWeek(start, 1) : thisWeek;
        const a = weekOf(first);
        const b = Math.max(a, weekOf(end));
        for (let w = a; w <= b; w++)
          if (w >= 0 && w < n) weeks[w] += rest / (b - a + 1);
      }
      const milestones = own
        .filter(i => i.dueDate)
        .map(i => ({
          id: i.id,
          title: i.title,
          date: i.dueDate!,
          exam: i.kind === ItemKind.EXAM,
          done: isItemDone(i),
        }))
        .sort((x, y) => (x.date < y.date ? -1 : 1));
      return {project, start, due, spent, left, weeks, milestones, unknown};
    });
}

export {addDays};
