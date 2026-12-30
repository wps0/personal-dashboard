/**
 * @fileoverview The hours there are for a week's tasks: the week's own number,
 * else your own for every week, else the ones you usually spend.
 */

import {planWeeks} from './horizon';
import type {ISODate, Settings} from './types';

/** The hours of a week that has no number of its own. */
export function everyWeekCapacity(
  settings: Pick<Settings, 'planCapacity'>,
  usual: number | undefined,
): number | undefined {
  return settings.planCapacity ?? usual;
}

/** The hours of the week starting on the Monday `week`, as on the Plan page. */
export function weekCapacity(
  settings: Pick<Settings, 'planCapacity' | 'weekCapacity'>,
  week: ISODate,
  usual: number | undefined,
): {
  hours?: number;
  /** Your own number, not the usual one. */
  own: boolean;
  /** Why the week differs from others. */
  note?: string;
} {
  const [{capacity, note}] = planWeeks(
    [],
    [],
    week,
    1,
    everyWeekCapacity(settings, usual),
    settings.weekCapacity,
  );
  return {
    hours: capacity,
    own:
      (settings.weekCapacity[week]?.hours ?? settings.planCapacity) !==
      undefined,
    note,
  };
}
