/**
 * @fileoverview The long-term plan on a wide screen: the weeks' hours against
 * their capacity, pinned at the top, and a row per project below, all on one
 * scale of time.
 */

import {useEffect, useRef, useState, type ReactNode} from 'react';
import {setProjectDates} from '../actions';
import {PLAN_HOUR_PX, PLAN_NAME_LINES} from '../config';
import {
  MONDAY,
  addDays,
  daysBetween,
  monthName,
  shortDate,
  startOfWeek,
} from '../model/dates';
import {weeksBehind, type PlanRow, type PlanWeek} from '../model/horizon';
import {ItemKind, type ISODate, type Item} from '../model/types';
import {href, navigate} from '../router';
import {useStore} from '../store';
import {useUi} from '../ui';
import {DateField} from './date_field';
import {AreaToggles, OVER_FILL, quiet, wholeHours} from './plan_parts';

/** The projects' column; LEFT_WIDTH is its w-52 in pixels. */
const LEFT = 'w-52 shrink-0 pr-4';
const LEFT_WIDTH = 208;
/** A task name's line (leading-[15px]). */
const NAME_LINE = 15;
/** Room above the tallest week, for its number. */
const LOAD_HEADROOM = 1.25;
/** Beyond this many weeks, a week is too narrow for its number. */
const NUMBERED_WEEKS = 40;

/** A project's dates while it's dragged. */
export interface MovedProject {
  id: string;
  startDate?: ISODate;
  dueDate?: ISODate;
}

/** Where a date falls across the chart, 0–100. */
type Position = (date: ISODate) => number;

export function PlanChart({
  rows,
  weeks,
  today,
  open,
  onMoving,
}: {
  rows: PlanRow[];
  weeks: PlanWeek[];
  today: ISODate;
  /** The Monday of the week open in the panel. */
  open?: ISODate;
  /** A project's dates while one is dragged; null once it's let go. */
  onMoving(moving: MovedProject | null): void;
}) {
  const areas = useStore(s => s.data.areas);
  const hidden = useUi(s => s.planHidden);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) =>
      setWidth(e.contentRect.width - LEFT_WIDTH),
    );
    seen.observe(frame.current!);
    return () => seen.disconnect();
  }, []);
  const from = weeks[0].start;
  const pos: Position = d => (daysBetween(from, d) / (weeks.length * 7)) * 100;
  const months = weeks
    .flatMap(w => Array.from({length: 7}, (_, i) => addDays(w.start, i)))
    .filter((d, i) => i === 0 || d.endsWith('-01'));
  const weekWidth = 100 / weeks.length;
  const grid = (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {weeks.map((w, i) => (
        <span
          key={w.start}
          className={`absolute inset-y-0 ${w.start === open ? 'bg-raised' : w.over ? 'bg-danger/8' : 'hidden'}`}
          style={{left: `${i * weekWidth}%`, width: `${weekWidth}%`}}
        />
      ))}
      {months.slice(1).map(d => (
        <span
          key={d}
          className="absolute inset-y-0 border-l border-line"
          style={{left: `${pos(d)}%`}}
        />
      ))}
      {today >= from && (
        <span
          className="absolute inset-y-0 border-l border-fg/70"
          style={{left: `${pos(today)}%`}}
        />
      )}
    </div>
  );
  return (
    <div ref={frame}>
      <div className="sticky top-0 z-20 -mx-6 border-b border-line bg-bg px-6 pt-3 pb-3">
        <div className="flex">
          <div className={LEFT} />
          <div className="relative h-5 flex-1 text-[12px]">
            {months.map((d, i) => {
              const next = months[i + 1];
              // No room for the name of a month that only just shows.
              if (next && pos(next) - pos(d) < 3) return null;
              return (
                <span
                  key={d}
                  className="absolute pl-1.5 font-medium text-fg"
                  style={{left: `${pos(d)}%`}}
                >
                  {monthName(d.slice(0, 7)).slice(0, 3)}
                </span>
              );
            })}
          </div>
        </div>
        <div className="flex">
          <AreaToggles className={`${LEFT} content-end gap-x-3 gap-y-0.5`} />
          <Load weeks={weeks} open={open}>
            {grid}
          </Load>
        </div>
      </div>
      {areas.map(a => (
        <section
          key={a.id}
          aria-label={a.name}
          className={hidden.includes(a.id) ? 'opacity-40' : ''}
        >
          {rows
            .filter(r => r.project.areaId === a.id)
            .map(r => (
              <ProjectRow
                key={r.project.id}
                row={r}
                color={a.color}
                today={today}
                pos={pos}
                from={from}
                width={width}
                onMoving={onMoving}
              >
                {grid}
              </ProjectRow>
            ))}
        </section>
      ))}
    </div>
  );
}

/** The hours each week needs, by area, against its capacity. */
function Load({
  weeks,
  open,
  children,
}: {
  weeks: PlanWeek[];
  open?: ISODate;
  children: ReactNode;
}) {
  const max =
    Math.max(1, ...weeks.map(w => Math.max(w.need, w.capacity ?? 0))) *
    LOAD_HEADROOM;
  const pct = (hours: number) => (hours / max) * 100;
  const last = weeks.at(-1)!.capacity;
  const line = weeks
    .map((w, i) => {
      const y = 100 - pct(w.capacity ?? 0);
      return `${i ? 'L' : 'M'}${i},${y} L${i + 1},${y}`;
    })
    .join(' ');
  return (
    <div className="relative h-20 flex-1 border-b border-strong/80">
      {children}
      <div className="absolute inset-0 flex">
        {weeks.map(w => (
          <button
            key={w.start}
            className="group relative h-full flex-1"
            aria-pressed={w.start === open}
            title={`Week of ${shortDate(w.start)}: ${wholeHours(w.need)}${w.capacity === undefined ? '' : ` of ${wholeHours(w.capacity)}`}`}
            onClick={() =>
              navigate({
                name: 'plan',
                week: w.start === open ? undefined : w.start,
              })
            }
          >
            <span
              className="absolute inset-x-px bottom-0 flex flex-col-reverse overflow-hidden group-hover:brightness-125"
              style={{height: `${pct(w.need)}%`}}
            >
              {w.byArea.map(
                a =>
                  a.hours > 0 && (
                    <span
                      key={a.area.id}
                      style={{
                        background: quiet(a.area.color),
                        flexGrow: a.hours,
                      }}
                    />
                  ),
              )}
            </span>
            {w.over > 0 && (
              <span
                className="absolute inset-x-px"
                style={{
                  bottom: `${pct(w.need - w.over)}%`,
                  height: `${pct(w.over)}%`,
                  background: OVER_FILL,
                }}
              />
            )}
            {w.over > 0 && weeks.length <= NUMBERED_WEEKS && (
              <span
                className="absolute inset-x-0 text-center text-[11px] font-semibold text-strong tabular-nums"
                style={{bottom: `calc(${pct(w.need)}% + 1px)`}}
              >
                {Math.round(w.need)}
              </span>
            )}
          </button>
        ))}
      </div>
      {last !== undefined && (
        <>
          <svg
            viewBox={`0 0 ${weeks.length} 100`}
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden
          >
            <path
              d={line}
              fill="none"
              stroke="var(--color-strong)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            className="pointer-events-none absolute right-0 text-[12px] text-fg"
            style={{bottom: `calc(${pct(last)}% + 3px)`}}
          >
            capacity {wholeHours(last)}
          </span>
        </>
      )}
    </div>
  );
}

/** A due task on a project's row, and the line its name is on (-1: no room). */
interface Mark {
  item: Item;
  x: number;
  left: number;
  line: number;
}

/**
 * Places the names under their marks. From the last one back: a name with no
 * room goes a line lower, so the stem down to it passes left of the later
 * names.
 */
function placeNames(items: Item[], pos: Position, width: number): Mark[] {
  const starts: number[] = [];
  return [...items].reverse().map(item => {
    const x = (pos(item.dueDate!) / 100) * width;
    // About the width of the name at 12px.
    const long = item.title.length * 6.3 + 10;
    const left = Math.max(0, Math.min(x - 3, width - long));
    let line = 0;
    while (line < starts.length && starts[line] < left + long) line++;
    if (line >= PLAN_NAME_LINES) return {item, x, left, line: -1};
    starts[line] = left;
    return {item, x, left: line ? left + 6 : left, line};
  });
}

/** A project: its hours a week as the bar's height, and what's due when. */
function ProjectRow({
  row,
  color,
  today,
  pos,
  from,
  width,
  onMoving,
  children,
}: {
  row: PlanRow;
  color: string;
  today: ISODate;
  pos: Position;
  /** The first day shown. */
  from: ISODate;
  /** The chart's width in pixels. */
  width: number;
  onMoving(moving: MovedProject | null): void;
  children: ReactNode;
}) {
  const openItem = useUi(s => s.openItem);
  const {project, start, end, left, weeks, unestimated, undated} = row;
  const a = Math.max(0, pos(start));
  const b = end ? Math.min(100, pos(addDays(end, 1))) : 0;
  const marks = placeNames(
    row.due.filter(i => pos(i.dueDate!) >= 0 && pos(i.dueDate!) < 100),
    pos,
    width,
  );
  const lines = Math.max(1, ...marks.map(m => m.line + 1));
  /** The bar's foot, above the names. */
  const base = 8 + lines * NAME_LINE;
  const height = base + 10 + Math.max(...weeks) * PLAN_HOUR_PX;
  const behind = weeksBehind(row, today);
  const link = href({name: 'projects', id: project.id});
  const weekWidth = 100 / weeks.length;
  const dayWidth = width / (weeks.length * 7);
  const busy = weeks.map((hours, i) => (hours > 0.05 ? i + 1 : 0));
  /** Where the row is empty from, for the hours with no date. */
  const free = Math.max(b, pos(today), Math.max(...busy) * weekWidth);
  const roomForUndated = free < 80;
  return (
    <div className="flex">
      <a
        href={link}
        className={`${LEFT} group flex flex-col justify-end`}
        style={{paddingBottom: base - 17}}
      >
        <span className="truncate font-medium text-strong group-hover:underline">
          {project.name}
        </span>
        <span className="text-[12px] text-dim">
          {(left > 0 || !unestimated) && `${wholeHours(left)} left`}
          {behind > 0 && (
            <span
              title={`Behind an even pace from ${shortDate(start)} to ${shortDate(end!)}`}
            >
              , {behind} week{behind === 1 ? '' : 's'} behind
            </span>
          )}
          {unestimated > 0 &&
            `${left > 0 ? ', ' : ''}${unestimated} with no estimate`}
          {undated > 0 &&
            !roomForUndated &&
            `, ${wholeHours(undated)} with no due date`}
        </span>
      </a>
      <div
        className="group/row relative flex-1"
        style={{height: Math.max(54, height)}}
      >
        {children}
        {weeks.map((hours, i) => {
          const from = Math.max(i * weekWidth, a);
          const to = Math.min((i + 1) * weekWidth, end ? b : 100);
          return (
            hours > 0.05 && (
              <span
                key={i}
                className="absolute"
                style={{
                  left: `${Math.min(from, i * weekWidth + weekWidth / 2)}%`,
                  width: `calc(${Math.max(to - from, weekWidth / 2)}% + 0.5px)`,
                  height: hours * PLAN_HOUR_PX,
                  bottom: base,
                  background: quiet(color),
                }}
              />
            )
          );
        })}
        {b > a && (
          <span
            className="absolute h-0.5"
            style={{
              left: `${a}%`,
              width: `${b - a}%`,
              bottom: base - 1,
              background: color,
            }}
          />
        )}
        {undated > 0 && roomForUndated && (
          <div
            className="absolute flex items-center gap-2 text-[12px] text-dim"
            style={{left: `calc(${free}% + 12px)`, bottom: base - 8}}
          >
            {wholeHours(undated)} due by
            <DateField
              value={undefined}
              onChange={dueDate =>
                dueDate && setProjectDates(project, {dueDate})
              }
              placeholder="pick a date"
            />
          </div>
        )}
        {pos(end ?? start) >= 0 && a < 100 && (
          <Edge
            label={`${project.name} starts`}
            date={start < from ? from : start}
            byWeek
            max={end}
            at={a}
            base={base}
            color={color}
            dayWidth={dayWidth}
            onMove={date =>
              onMoving(date ? {id: project.id, startDate: date} : null)
            }
            onDrop={startDate => setProjectDates(project, {startDate})}
          />
        )}
        {end && b > 0 && pos(addDays(end, 1)) <= 100 && (
          <Edge
            label={`${project.name} is due`}
            date={end}
            min={start < from ? from : start}
            at={b}
            base={base}
            color={color}
            dayWidth={dayWidth}
            onMove={date =>
              onMoving(date ? {id: project.id, dueDate: date} : null)
            }
            onDrop={dueDate => setProjectDates(project, {dueDate})}
          />
        )}
        {marks.map(m => (
          <Milestone
            key={m.item.id}
            mark={m}
            base={base}
            onOpen={() => openItem(m.item.id)}
          />
        ))}
      </div>
    </div>
  );
}

/** An end of a project's bar: drag it, or move it with the arrow keys. */
function Edge({
  label,
  date,
  byWeek = false,
  min,
  max,
  at,
  base,
  color,
  dayWidth,
  onMove,
  onDrop,
}: {
  label: string;
  date: ISODate;
  /** It moves from Monday to Monday, not by days. */
  byWeek?: boolean;
  /** It can't go past the bar's other end. */
  min?: ISODate;
  max?: ISODate;
  /** Across the chart, 0–100. */
  at: number;
  base: number;
  color: string;
  /** A day in pixels. */
  dayWidth: number;
  onMove(date: ISODate | null): void;
  onDrop(date: ISODate): void;
}) {
  const grabbed = useRef<{x: number; date: ISODate} | null>(null);
  const [to, setTo] = useState<ISODate | null>(null);
  const moved = (from: ISODate, days: number) => {
    const next = byWeek
      ? startOfWeek(addDays(from, days + 3), MONDAY)
      : addDays(from, days);
    return min && next < min ? min : max && next > max ? max : next;
  };
  const stop = () => {
    grabbed.current = null;
    setTo(null);
    onMove(null);
  };
  return (
    <button
      aria-label={`${label}, ${shortDate(date)}`}
      title="Drag to move it, or use the arrow keys"
      className={`absolute z-10 h-5 w-4 -translate-x-1/2 cursor-ew-resize touch-none group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 ${to ? '' : 'opacity-0'}`}
      style={{left: `${at}%`, bottom: base - 10}}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId);
        grabbed.current = {x: e.clientX, date};
      }}
      onPointerMove={e => {
        const from = grabbed.current;
        if (!from) return;
        const days = Math.round((e.clientX - from.x) / dayWidth);
        const next = moved(from.date, days);
        if (next === (to ?? from.date)) return;
        setTo(next);
        onMove(next);
      }}
      onPointerUp={() => {
        const from = grabbed.current?.date;
        stop();
        if (to && to !== from) onDrop(to);
      }}
      onPointerCancel={stop}
      onKeyDown={e => {
        const step = {ArrowLeft: -1, ArrowRight: 1}[e.key];
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        const next = moved(date, step * (byWeek || e.shiftKey ? 7 : 1));
        if (next !== date) onDrop(next);
      }}
    >
      <span
        className="mx-auto block h-full w-1.5 rounded-sm"
        style={{background: color}}
      />
      {to && (
        <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 rounded bg-raised px-1.5 text-[12px] whitespace-nowrap text-strong">
          {shortDate(to)}
        </span>
      )}
    </button>
  );
}

function Milestone({
  mark: {item, x, left, line},
  base,
  onOpen,
}: {
  mark: Mark;
  base: number;
  onOpen(): void;
}) {
  const stem = line * NAME_LINE + 6;
  const label = `${item.title}, due ${shortDate(item.dueDate!)}`;
  const mark = `absolute h-2 w-2 ${item.kind === ItemKind.EXAM ? 'rotate-45 bg-strong' : 'rounded-full border-2 border-strong bg-bg'}`;
  const at = {left: x - 4, bottom: base - 4};
  // With no room for its name, the mark itself opens the task.
  if (line < 0)
    return (
      <button
        className={mark}
        style={at}
        title={label}
        aria-label={label}
        onClick={onOpen}
      />
    );
  return (
    <>
      {line > 0 && (
        <span
          className="absolute border-l border-dim/60"
          style={{left: x, bottom: base - stem, height: stem}}
        />
      )}
      <span className={mark} style={at} />
      <button
        className="absolute text-[12px] leading-[15px] whitespace-nowrap text-fg hover:underline"
        style={{left, bottom: base - 5 - (line + 1) * NAME_LINE}}
        title={label}
        aria-label={label}
        onClick={onOpen}
      >
        {item.title}
      </button>
    </>
  );
}
