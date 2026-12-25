/**
 * @fileoverview The card under a hovered week of the long-term plan: what its
 * hours are for, for one project or for all of them.
 */

import {useLayoutEffect, useRef, type ReactNode} from 'react';
import {addDays, shortDate, startOfWeek, MONDAY} from '../model/dates';
import type {PlanRow, PlanWeek} from '../model/horizon';
import type {Item} from '../model/types';
import {useStore} from '../store';
import {busiest, dueIn, weekRange, wholeHours} from './plan_parts';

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
  today,
}: {
  at: PlanHover;
  week: PlanWeek;
  /** The rows whose hours count. */
  rows: PlanRow[];
  today: string;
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
      <ProjectWeek row={row} week={week} index={index} today={today} />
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
      className="pointer-events-none fixed z-50 w-64 rounded-lg border border-line bg-panel px-3 py-2.5 text-[13px] text-dim shadow-xl"
    >
      {children}
    </div>
  );
}

function ProjectWeek({
  row,
  week,
  index,
  today,
}: {
  row: PlanRow;
  week: PlanWeek;
  index: number;
  today: string;
}) {
  const hours = row.weeks[index];
  const planned = row.planned[index];
  const due = dueIn([row], week, addDays(week.start, 7));
  const current = week.start === startOfWeek(today, MONDAY);
  return (
    <>
      <p className="font-semibold text-strong">{row.project.name}</p>
      {hours < 0.05 ? (
        row.start > week.start && <p>Starts on {shortDate(row.start)}.</p>
      ) : (
        <>
          <p>
            <b className="text-[15px] text-strong">{wholeHours(hours)}</b> in
            the week of {shortDate(week.start)}
          </p>
          <p className="mt-1">
            Its share of the {wholeHours(row.left)} left
            {row.end && row.end >= today && (
              <>
                , to finish by{' '}
                <span className="whitespace-nowrap">{shortDate(row.end)}</span>
              </>
            )}
            .{' '}
            {planned >= 0.5
              ? `${wholeHours(planned)} of it ${current ? 'done or planned' : 'planned'}.`
              : 'None of it planned yet.'}
          </p>
        </>
      )}
      <Due items={due} />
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
  const areas = useStore(s => s.data.areas);
  return (
    <>
      <p className="font-semibold text-strong">{weekRange(week.start)}</p>
      <p>
        <b className="text-[15px] text-strong">{wholeHours(week.need)}</b>{' '}
        needed
        {week.capacity !== undefined &&
          (week.over
            ? `, ${wholeHours(week.over)} over your capacity`
            : ` of your ${wholeHours(week.capacity)}`)}
        {week.note && ` (${week.note})`}
      </p>
      <ul className="mt-1">
        {busiest(rows, index).map(r => (
          <li key={r.project.id} className="flex items-center gap-2">
            <span
              className="h-0.5 w-3 shrink-0"
              style={{
                background: areas.find(a => a.id === r.project.areaId)?.color,
              }}
            />
            <span className="w-7 shrink-0 text-right font-medium text-strong tabular-nums">
              {wholeHours(r.weeks[index])}
            </span>
            <span className="truncate">{r.project.name}</span>
          </li>
        ))}
      </ul>
      <Due items={dueIn(rows, week, addDays(week.start, 7))} />
    </>
  );
}

function Due({items}: {items: Item[]}) {
  if (!items.length) return null;
  return (
    <ul className="mt-1.5 border-t border-line pt-1.5">
      {items.map(i => (
        <li key={i.id} className="flex gap-2">
          <span className="min-w-0 flex-1 truncate text-fg">{i.title}</span>
          due {shortDate(i.dueDate!)}
        </li>
      ))}
    </ul>
  );
}
