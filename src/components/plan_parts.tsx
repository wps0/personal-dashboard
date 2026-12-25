/** @fileoverview What the long-term plan's desktop chart and phone list share. */

import {fmtDuration} from '../format';
import {addDays, shortDate} from '../model/dates';
import type {PlanRow, PlanWeek} from '../model/horizon';
import type {ISODate} from '../model/types';
import {useStore} from '../store';
import {useUi} from '../ui';

/** Whole hours: "24h". */
export const wholeHours = (x: number) => `${Math.round(x)}h`;

/** To a quarter of an hour: "1h 45m". */
export const quarterHours = (x: number) => fmtDuration(Math.round(x * 4) / 4);

/** A week's days: "11 to 17 Jan", "28 Dec to 3 Jan". */
export function weekRange(monday: ISODate): string {
  const end = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === end.slice(0, 7);
  return `${sameMonth ? Number(monday.slice(8)) : shortDate(monday)} to ${shortDate(end)}`;
}

/** An area's colour, quieter; solid, so weeks side by side show no seams. */
export const quiet = (color: string) =>
  `color-mix(in srgb, ${color} 60%, var(--color-bg))`;

/** The same for hours not in a session yet. */
export const faint = (color: string) =>
  `color-mix(in srgb, ${color} 32%, var(--color-bg))`;

/** The hours over a week's capacity. */
export const OVER_FILL =
  'repeating-linear-gradient(135deg, var(--color-danger) 0 3px, color-mix(in srgb, var(--color-danger) 45%, transparent) 3px 6px)';

/** The rows that need hours in week `i`, the most first. */
export function busiest(rows: readonly PlanRow[], i: number): PlanRow[] {
  return rows
    .filter(r => r.weeks[i] >= 0.25)
    .sort((a, b) => b.weeks[i] - a.weeks[i]);
}

/** The tasks of `rows` with hours in week `i`, the most first. */
export function tasksIn(rows: readonly PlanRow[], i: number) {
  return rows
    .flatMap(({project, tasks}) =>
      tasks.map(({item, weeks, planned}) => ({
        project,
        item,
        hours: weeks[i],
        planned: planned[i],
      })),
    )
    .filter(t => quarterHours(t.hours) !== '0h')
    .sort((a, b) => b.hours - a.hours);
}

/** The tasks of `rows` due in the week, soonest first. */
export function dueIn(rows: readonly PlanRow[], week: PlanWeek, end: string) {
  return rows
    .flatMap(r => r.due)
    .filter(i => i.dueDate! >= week.start && i.dueDate! < end)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
}

/** Which areas' hours count, each with its colour. */
export function AreaToggles({className}: {className: string}) {
  const areas = useStore(s => s.data.areas);
  const hidden = useUi(s => s.planHidden);
  const toggle = useUi(s => s.togglePlanArea);
  return (
    <div className={`flex flex-wrap text-[12px] ${className}`}>
      {areas.map(a => {
        const on = !hidden.includes(a.id);
        return (
          <label key={a.id} className="flex items-center gap-1.5">
            <input type="checkbox" checked={on} onChange={() => toggle(a.id)} />
            <span
              className={`h-2.5 w-2.5 ${on ? '' : 'opacity-30'}`}
              style={{background: a.color}}
            />
            <span className={on ? 'text-fg' : 'text-dim'}>{a.name}</span>
          </label>
        );
      })}
    </div>
  );
}

/** What the chart's marks mean. */
export function PlanKey() {
  return (
    <ul className="flex flex-wrap justify-end gap-x-4 text-[12px] text-dim">
      {KEY.map(k => (
        <li key={k.label} className="flex items-center gap-1.5">
          <span className={k.mark} style={{background: k.fill}} />
          {k.label}
        </li>
      ))}
    </ul>
  );
}

const KEY: {label: string; mark: string; fill?: string}[] = [
  {
    label: 'hours needed',
    mark: 'h-3 w-3 rounded-t-[3px]',
    fill: faint('var(--color-dim)'),
  },
  {
    label: 'planned already',
    mark: 'h-3 w-3 rounded-t-[3px]',
    fill: 'var(--color-dim)',
  },
  {
    label: 'over capacity',
    mark: 'h-3 w-3 rounded-t-[3px]',
    fill: OVER_FILL,
  },
  {
    label: 'task due',
    mark: 'h-2 w-2 rounded-full border-2 border-strong',
  },
  {label: 'exam', mark: 'h-2 w-2 rotate-45 bg-strong'},
];
