import {shortDate} from './model/dates';
import type {Allocation, ISODate} from './model/types';
import {useStore} from './store';
import {withUndo} from './toast';
import {unreachable} from './unreachable';

/**
 * Where a leftover goes: picked for the week ahead, off the plan (its hours
 * are the task's to plan again), or done after all.
 */
export type LeftoverTo = 'next' | 'backlog' | 'done';

export interface LeftoverChoice {
  alloc: Allocation;
  to: LeftoverTo;
  /** The hours it took, when done. */
  hours: number;
}

/**
 * Wraps up the week starting on `week` in one undo step: each leftover goes
 * where it's chosen to, `next` being the Monday of the week ahead.
 */
export function wrapUpWeek(
  week: ISODate,
  next: ISODate,
  choices: readonly LeftoverChoice[],
) {
  const s = useStore.getState();
  withUndo(`Wrapped up the week of ${shortDate(week)}`, () => {
    for (const {alloc, to, hours} of choices)
      switch (to) {
        case 'next':
          s.deleteAllocation(alloc.id);
          s.addPick(alloc.itemId, next, alloc.plannedHours);
          break;
        case 'backlog':
          s.deleteAllocation(alloc.id);
          break;
        case 'done':
          // Its date makes a pick a session of its week's last day.
          s.updateAllocation(alloc.id, {
            date: alloc.date,
            done: true,
            actualHours: hours,
          });
          break;
        default:
          unreachable(to);
      }
  });
}
