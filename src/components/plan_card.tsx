/**
 * @fileoverview The card under a hovered week of the long-term plan: the
 * tasks its hours are for, of one project or of all of them.
 */

import {useLayoutEffect, useRef, type ReactNode} from 'react';
import {PLAN_CARD_TASKS} from '../config';
import {addDays, shortDate} from '../model/dates';
import type {PlanRow, PlanWeek} from '../model/horizon';
import {isItemDone} from '../model/selectors';
import {useStore} from '../store';
import {
  dueIn,
  faint,
  quarterHours,
  quiet,
  tasksIn,
  weekRange,
  wholeHours,
} from './plan_parts';

/** Space between the card and what it's about, and the window's edge. */
const GAP = 6;

/** What's hovered: a week, of one project or (with no row) of all. */
export interface PlanHover {
  index: number;
  /** The project's id. */
  row?: string;
  /** The hovered week's place in the window; the card hangs below it. */
  left: number;
  top: number;
  bottom: number;
}

export function PlanCard({
  at,
  week,
  rows,
}: {
  at: PlanHover;
  week: PlanWeek;
  /** The rows whose hours count. */
  rows: PlanRow[];
}) {
  const {index} = at;
  if (!at.row)
    return (
      <Card at={at}>
        <WholeWeek week={week} index={index} rows={rows} />
      </Card>
    );
  const row = rows.find(r => r.project.id === at.row);
  // Nothing to say of a week after the project's end.
  if (
    !row ||
    (row.weeks[index] < 0.05 &&
      row.start <= week.start &&
      !dueIn([row], week, addDays(week.start, 7)).length)
  )
    return null;
  return (
    <Card at={at}>
      <ProjectWeek row={row} week={week} index={index} />
    </Card>
  );
}

function Card({at, children}: {at: PlanHover; children: ReactNode}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current!;
    const {offsetWidth: w, offsetHeight: h} = card;
    const below = at.bottom + GAP;
    const top = below + h > window.innerHeight ? at.top - GAP - h : below;
    card.style.left = `${Math.max(GAP, Math.min(at.left, window.innerWidth - w - GAP))}px`;
    card.style.top = `${Math.max(GAP, top)}px`;
  });
  return (
    <div
      ref={ref}
      role="tooltip"
      className="pointer-events-none fixed z-50 w-96 rounded-lg border border-line bg-panel px-3 py-2.5 text-[13px] text-dim shadow-xl"
    >
      {children}
    </div>
  );
}

function ProjectWeek({
  row,
  week,
  index,
}: {
  row: PlanRow;
  week: PlanWeek;
  index: number;
}) {
  const hours = row.weeks[index];
  const planned = row.planned[index];
  return (
    <>
      <p className="font-semibold text-strong">{row.project.name}</p>
      {hours < 0.05 ? (
        row.start > week.start && <p>Starts on {shortDate(row.start)}.</p>
      ) : (
        <p>
          <b className="text-[15px] text-strong">{wholeHours(hours)}</b> in the
          week of {shortDate(week.start)}
          {planned >= 0.5 && `, ${wholeHours(planned)} of it planned`}
        </p>
      )}
      <Tasks rows={[row]} week={week} index={index} />
    </>
  );
}

function WholeWeek({
  week,
  index,
  rows,
}: {
  week: PlanWeek;
  index: number;
  rows: PlanRow[];
}) {
  return (
    <>
      <p className="font-semibold text-strong">{weekRange(week.start)}</p>
      <p>
        <b className="text-[15px] text-strong">{wholeHours(week.need)}</b>{' '}
        estimated
        {week.capacity !== undefined &&
          (week.over
            ? `, ${wholeHours(week.over)} overallocated`
            : ` of your ${wholeHours(week.capacity)}`)}
        {week.note && ` (${week.note})`}
      </p>
      <Tasks rows={rows} week={week} index={index} />
    </>
  );
}

/** The tasks the week's hours are for, the most first, then the others due in it. */
function Tasks({
  rows,
  week,
  index,
}: {
  rows: PlanRow[];
  week: PlanWeek;
  index: number;
}) {
  const areas = useStore(s => s.data.areas);
  const all = tasksIn(rows, index);
  const listed = all.slice(0, PLAN_CARD_TASKS);
  const rest = all.slice(PLAN_CARD_TASKS);
  const due = dueIn(rows, week, addDays(week.start, 7));
  const others = due.filter(i => !listed.some(t => t.item.id === i.id));
  if (!listed.length && !others.length) return null;
  return (
    <ul className="mt-1.5 space-y-0.5 border-t border-line pt-1.5">
      {listed.map(({item, project, hours, planned}) => {
        const color =
          areas.find(a => a.id === project.areaId)?.color ?? 'var(--color-dim)';
        return (
          <li key={item.id} className="flex items-center gap-2">
            <span
              className="h-2.5 w-3 shrink-0 overflow-hidden rounded-t-[2px]"
              style={{background: faint(color)}}
            >
              <span
                className="block h-full"
                style={{
                  width: `${(planned / hours) * 100}%`,
                  background: quiet(color),
                }}
              />
            </span>
            <span className="w-13 shrink-0 text-right font-medium text-strong tabular-nums">
              {quarterHours(hours)}
            </span>
            <span
              className={`min-w-0 flex-1 truncate ${isItemDone(item) ? 'line-through' : 'text-fg'}`}
            >
              {item.title}
            </span>
            {due.includes(item) ? (
              <span className="shrink-0">due {shortDate(item.dueDate!)}</span>
            ) : (
              rows.length > 1 && (
                <span className="max-w-[40%] truncate">{project.name}</span>
              )
            )}
          </li>
        );
      })}
      {rest.length > 0 && (
        <li className="flex gap-2">
          <span className="w-18 shrink-0 text-right tabular-nums">
            {quarterHours(rest.reduce((sum, t) => sum + t.hours, 0))}
          </span>
          {rest.length === 1 ? '1 more task' : `${rest.length} more tasks`}
        </li>
      )}
      {others.map(i => (
        <li key={i.id} className="flex gap-2">
          <span className="ml-20 min-w-0 flex-1 truncate text-fg">
            {i.title}
          </span>
          <span className="shrink-0">due {shortDate(i.dueDate!)}</span>
        </li>
      ))}
    </ul>
  );
}
