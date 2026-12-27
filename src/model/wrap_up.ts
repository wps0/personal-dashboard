/**
 * @fileoverview Wrapping up a week: what was planned in it against what was
 * done, what's left over, and the room for that in the week ahead.
 */

import {addDays} from './dates';
import {planWeeks, usualHours} from './horizon';
import {isPick, lastDay, weekOf} from './picks';
import {
  actualHours,
  committedHours,
  isItemDone,
  plannedHours,
} from './selectors';
import type {Allocation, AppData, ISODate, Item, Project} from './types';

/** A session or pick that wasn't done, of a task still open. */
export interface Leftover {
  alloc: Allocation;
  item: Item;
}

/** A project in a week. */
export interface ProjectReview {
  project: Project;
  planned: number;
  done: number;
  /** In date order, those with no day last. */
  left: Leftover[];
}

export interface WeekReview {
  planned: number;
  done: number;
  /** How many sessions and picks are left over. */
  left: number;
  /** Those with something left over first, then by the hours planned. */
  projects: ProjectReview[];
}

/**
 * The Monday of the week to wrap up on the page of the week `shown`: itself
 * from its last day on, else the week just before the one ahead.
 */
export function weekToWrapUp(
  shown: ISODate,
  today: ISODate,
): ISODate | undefined {
  if (lastDay(shown) <= today) return shown;
  return shown === weekAhead(today) ? addDays(shown, -7) : undefined;
}

/** The Monday of the first week with days after `today`: leftovers go there. */
export function weekAhead(today: ISODate): ISODate {
  return weekOf(addDays(today, 1));
}

/**
 * Planned against done in the week starting on the Monday `week`. Sessions a
 * finished task didn't need count as neither.
 */
export function reviewWeek(
  data: Pick<AppData, 'items' | 'allocations' | 'projects'>,
  week: ISODate,
): WeekReview {
  const items = new Map(data.items.map(i => [i.id, i]));
  const byProject = new Map<string, {all: Allocation[]; left: Leftover[]}>();
  for (const alloc of data.allocations) {
    if (alloc.date < week || alloc.date > lastDay(week)) continue;
    const item = items.get(alloc.itemId);
    if (!item || (!alloc.done && isItemDone(item))) continue;
    const own = byProject.get(item.projectId) ?? {all: [], left: []};
    byProject.set(item.projectId, own);
    own.all.push(alloc);
    if (!alloc.done) own.left.push({alloc, item});
  }
  const projects = data.projects.flatMap((project): ProjectReview[] => {
    const own = byProject.get(project.id);
    if (!own) return [];
    const {all, left} = own;
    left.sort((a, b) => sortKey(a.alloc).localeCompare(sortKey(b.alloc)));
    return [
      {project, planned: plannedHours(all), done: actualHours(all), left},
    ];
  });
  projects.sort(
    (a, b) =>
      Number(b.left.length > 0) - Number(a.left.length > 0) ||
      b.planned - a.planned,
  );
  const total = (f: (p: ProjectReview) => number) =>
    projects.reduce((sum, p) => sum + f(p), 0);
  return {
    planned: total(p => p.planned),
    done: total(p => p.done),
    left: total(p => p.left.length),
    projects,
  };
}

function sortKey(a: Allocation): string {
  return a.date + (isPick(a) ? '~~' : (a.start ?? '~'));
}

/**
 * The hours already in the week starting on `week`, and its capacity as on
 * the long-term plan; unset while unknown.
 */
export function weekRoom(
  {allocations, settings}: Pick<AppData, 'allocations' | 'settings'>,
  today: ISODate,
  week: ISODate,
): {hours: number; capacity?: number} {
  const inWeek = allocations.filter(
    a =>
      a.date >= week && a.date <= lastDay(week) && (a.done || a.date >= today),
  );
  const [{capacity}] = planWeeks(
    [],
    [],
    week,
    1,
    settings.planCapacity ?? usualHours(allocations, today),
    settings.weekCapacity,
  );
  return {hours: committedHours(inWeek), capacity};
}
