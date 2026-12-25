/**
 * @fileoverview The long-term plan on a wide screen: the weeks' hours against
 * their capacity, pinned at the top, and a row per project below, all on one
 * scale of time.
 */

import {
  memo,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import {setProjectDates} from '../actions';
import {
  PLAN_HOUR_PX,
  PLAN_NAME_LINES,
  PLAN_NUMBER_MIN_PX,
  PLAN_STRIP_MAX_PX,
  PLAN_STRIP_MIN_PX,
  PLAN_STRIP_PX,
  PLAN_TASKS_MIN_PX,
} from '../config';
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
import {PlanCard, type PlanHover} from './plan_card';
import {
  AreaToggles,
  OVER_FILL,
  faint,
  quiet,
  tasksIn,
  wholeHours,
} from './plan_parts';
import {ResizeHandle, usePaneSize} from './resize_handle';

/** The projects' column; LEFT_WIDTH is its w-52 in pixels. */
const LEFT = 'w-52 shrink-0 pr-4';
const LEFT_WIDTH = 208;
/** A task name's line (leading-[15px]). */
const NAME_LINE = 15;
/** Room above the tallest week, for the capacity's name. */
const LOAD_HEADROOM = 1.05;
/** Weeks side by side don't touch. */
const WEEK_GAP = 'inset-x-[1.5px]';

/** A project's dates while it's dragged. */
export interface MovedProject {
  id: string;
  startDate?: ISODate;
  dueDate?: ISODate;
}

/** Where a date falls across the chart, 0–100. */
type Position = (date: ISODate) => number;

/** Positions over `n` weeks from `from`. */
function positions(from: ISODate, n: number): Position {
  return d => (daysBetween(from, d) / (n * 7)) * 100;
}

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
  const [hover, setHover] = useState<PlanHover | null>(null);
  const from = weeks[0].start;
  const weekWidth = width / weeks.length;
  const numbered = weekWidth >= PLAN_NUMBER_MIN_PX;

  /** The week under the pointer; over a task's name, the week it's due. */
  const onPointer = (e: PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const on = target.closest<HTMLElement>('[data-week-chart]');
    if (!on || e.buttons || target.closest('[data-edge]')) {
      setHover(null);
      return;
    }
    const box = on.getBoundingClientRect();
    const due = target.closest<HTMLElement>('[data-due]')?.dataset.due;
    const index = due
      ? Math.floor(daysBetween(from, due) / 7)
      : Math.floor((e.clientX - box.left) / weekWidth);
    if (index < 0 || index >= weeks.length) return;
    const row = on.dataset.weekChart || undefined;
    if (hover?.index === index && hover.row === row) return;
    const {top, bottom} = box;
    setHover({index, row, left: box.left + index * weekWidth, top, bottom});
  };

  const noted = weeks.some(w => w.note);
  const strip = usePaneSize('plan-strip', PLAN_STRIP_PX);
  return (
    <div
      ref={frame}
      className="relative"
      style={{'--strip': `${strip.size}px`} as CSSProperties}
      onPointerMove={onPointer}
      onPointerDown={onPointer}
      onPointerLeave={() => setHover(null)}
      onWheel={() => setHover(null)}
    >
      <div className="absolute inset-y-0 right-0" style={{left: LEFT_WIDTH}}>
        <Backdrop weeks={weeks} open={open} hover={hover?.index} />
      </div>
      <div className="sticky top-0 z-20 -mx-6 border-b border-line bg-bg px-6 pt-3">
        <div className="flex">
          <div className={`${LEFT} flex flex-col text-[12px] text-dim`}>
            <span className="mt-auto text-right leading-[18px]">Week of</span>
            <AreaToggles className="h-(--strip) content-end gap-x-3 gap-y-0.5" />
            <span className="text-right leading-[18px]">Hours needed</span>
            {noted && <span className="h-[18px]" />}
          </div>
          <div
            className="relative flex-1"
            data-week-chart=""
            onFocus={e => {
              const box = e.currentTarget.getBoundingClientRect();
              const index = weeks.findIndex(
                w => w.start === (e.target as HTMLElement).dataset.week,
              );
              if (index < 0 || !e.target.matches(':focus-visible')) return;
              const {top, bottom} = box;
              setHover({
                index,
                left: box.left + index * weekWidth,
                top,
                bottom,
              });
            }}
            onBlur={() => setHover(null)}
          >
            <Backdrop weeks={weeks} open={open} hover={hover?.index} />
            <Dates weeks={weeks} today={today} numbered={numbered} />
            <Load weeks={weeks} open={open} numbered={numbered} />
            {noted && <Notes weeks={weeks} />}
          </div>
        </div>
        <div className="relative">
          <span
            aria-hidden
            className="absolute inset-x-0 top-1 mx-auto h-1 w-10 rounded-full bg-dim/50"
          />
          <ResizeHandle
            pane={strip}
            sizes="before"
            axis="y"
            min={PLAN_STRIP_MIN_PX}
            max={PLAN_STRIP_MAX_PX}
            label="Resize the capacity chart"
            className="h-3"
          />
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
                from={from}
                width={width}
                onMoving={onMoving}
              />
            ))}
        </section>
      ))}
      {hover && (
        <PlanCard
          at={hover}
          week={weeks[hover.index]}
          rows={
            hover.row
              ? rows
              : rows.filter(r => !hidden.includes(r.project.areaId))
          }
        />
      )}
    </div>
  );
}

/** Behind the weeks: every other month shaded, and the week that's hovered or open. */
function Backdrop({
  weeks,
  open,
  hover,
}: {
  weeks: PlanWeek[];
  open?: ISODate;
  hover?: number;
}) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 flex">
      {weeks.map((w, i) => (
        <span
          key={w.start}
          className={`flex-1 ${w.start === open ? 'bg-accent/20' : i === hover ? 'bg-fg/12' : Number(w.start.slice(5, 7)) % 2 ? 'bg-fg/4' : ''}`}
        />
      ))}
    </div>
  );
}

/** The months, and each week's Monday. */
function Dates({
  weeks,
  today,
  numbered,
}: {
  weeks: PlanWeek[];
  today: ISODate;
  numbered: boolean;
}) {
  const month = (i: number) => weeks[i]?.start.slice(0, 7);
  const thisWeek = startOfWeek(today, MONDAY);
  return (
    <div aria-hidden className="relative flex text-[12px] leading-[18px]">
      {weeks.map((w, i) => (
        <span key={w.start} className="w-0 flex-1 text-center tabular-nums">
          <span className="block h-[18px] text-left font-medium whitespace-nowrap text-strong">
            {month(i) !== month(i - 1) && (
              <span className="pl-1">{monthName(month(i)).slice(0, 3)}</span>
            )}
          </span>
          <span className="block h-[18px]">
            {numbered && (
              <span
                className={
                  w.start === thisWeek
                    ? 'rounded-full bg-accent px-[clamp(1px,0.4em,6px)] font-medium text-on-accent'
                    : 'text-dim'
                }
              >
                {Number(w.start.slice(8))}
              </span>
            )}
          </span>
        </span>
      ))}
    </div>
  );
}

/** The weeks' own notes; one shared by weeks in a row spans them. */
function Notes({weeks}: {weeks: PlanWeek[]}) {
  const pct = 100 / weeks.length;
  return (
    <div aria-hidden className="relative h-[18px] text-[12px] text-fg">
      {weeks.map((w, i) => {
        if (!w.note || w.note === weeks[i - 1]?.note) return null;
        let end = i + 1;
        while (weeks[end]?.note === w.note) end++;
        // Its name may run on until the next note.
        let room = end;
        while (room < weeks.length && !weeks[room].note) room++;
        return (
          <span key={w.start}>
            <span
              className="absolute top-0 h-0.5 bg-fg"
              style={{
                left: `calc(${i * pct}% + 1.5px)`,
                width: `calc(${(end - i) * pct}% - 3px)`,
              }}
            />
            <span
              className="absolute top-0.5 truncate pl-1 leading-4"
              style={{left: `${i * pct}%`, maxWidth: `${(room - i) * pct}%`}}
            >
              {w.note}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/** The hours each week needs, by area, against its capacity. */
function Load({
  weeks,
  open,
  numbered,
}: {
  weeks: PlanWeek[];
  open?: ISODate;
  numbered: boolean;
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
    <div className="relative flex">
      {weeks.map(w => (
        <button
          key={w.start}
          data-week={w.start}
          className="w-0 flex-1"
          aria-pressed={w.start === open}
          aria-label={`Week of ${shortDate(w.start)}: ${wholeHours(w.need)}${w.capacity === undefined ? '' : ` of ${wholeHours(w.capacity)}`}`}
          onClick={() =>
            navigate({
              name: 'plan',
              week: w.start === open ? undefined : w.start,
            })
          }
        >
          <span className="relative block h-(--strip) border-b border-dim">
            <span
              className={`absolute bottom-0 flex flex-col-reverse overflow-hidden rounded-t-[3px] ${WEEK_GAP}`}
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
                className={`absolute rounded-t-[3px] ${WEEK_GAP}`}
                style={{
                  bottom: `${pct(w.need - w.over)}%`,
                  height: `${pct(w.over)}%`,
                  background: OVER_FILL,
                }}
              />
            )}
          </span>
          <span
            className={`block h-[18px] text-[12px] leading-[18px] tabular-nums ${w.over ? 'font-semibold text-strong' : 'text-dim'}`}
          >
            {numbered && w.need >= 0.5 && Math.round(w.need)}
          </span>
        </button>
      ))}
      {last !== undefined && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-(--strip)">
          <svg
            viewBox={`0 0 ${weeks.length} 100`}
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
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
            className="absolute right-0 rounded bg-bg/85 px-1 text-[12px] leading-4 text-fg"
            style={{bottom: `calc(${pct(last)}% + 3px)`}}
          >
            capacity {wholeHours(last)}
          </span>
        </div>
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

/**
 * A project: a block for each week, as high as the hours it needs then (those
 * in sessions stronger), and what's due when. Memoized: hovering redraws only the backdrop and the card.
 */
const ProjectRow = memo(function ProjectRow({
  row,
  color,
  today,
  from,
  width,
  onMoving,
}: {
  row: PlanRow;
  color: string;
  today: ISODate;
  /** The first day shown. */
  from: ISODate;
  /** The chart's width in pixels. */
  width: number;
  onMoving(moving: MovedProject | null): void;
}) {
  const openItem = useUi(s => s.openItem);
  const {project, start, end, left, weeks, planned} = row;
  const {unestimated, undated} = row;
  const pos = positions(from, weeks.length);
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
  const height = base + 22 + Math.max(...weeks) * PLAN_HOUR_PX;
  const behind = weeksBehind(row, today);
  const link = href({name: 'projects', id: project.id});
  const weekWidth = 100 / weeks.length;
  const dayWidth = width / (weeks.length * 7);
  const numbered = dayWidth * 7 >= PLAN_NUMBER_MIN_PX;
  const named = dayWidth * 7 >= PLAN_TASKS_MIN_PX;
  // Its line is under whole weeks, as the blocks are.
  const firstWeek = Math.floor(a / weekWidth);
  const lastWeek = Math.ceil(b / weekWidth - 0.01);
  const busy = weeks.map((hours, i) => (hours > 0.05 ? i + 1 : 0));
  /** Where the row is empty from, for the hours with no date. */
  const free = Math.max(
    lastWeek * weekWidth,
    pos(today),
    Math.max(...busy) * weekWidth,
  );
  const roomForUndated = free < 80;
  return (
    <div className="relative flex border-b border-line/60">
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
        data-week-chart={project.id}
        style={{height: Math.max(54, height)}}
      >
        {weeks.map(
          (hours, i) =>
            hours > 0.05 && (
              <span
                key={i}
                className="absolute text-center text-[11px] text-fg tabular-nums"
                style={{
                  left: `${i * weekWidth}%`,
                  width: `${weekWidth}%`,
                  height: hours * PLAN_HOUR_PX,
                  bottom: base,
                }}
              >
                <span
                  className={`absolute inset-y-0 overflow-hidden rounded-t-[3px] ${WEEK_GAP}`}
                  style={{background: faint(color)}}
                >
                  <span
                    className="absolute inset-x-0 bottom-0"
                    style={{
                      height: planned[i] * PLAN_HOUR_PX,
                      background: quiet(color),
                    }}
                  />
                </span>
                {numbered && hours >= 0.5 && (
                  <span
                    className={`absolute inset-x-0 bottom-full truncate leading-[14px] ${named ? 'px-1.5 text-left' : ''}`}
                  >
                    {named ? (
                      <>
                        <b className="text-strong">{wholeHours(hours)}</b>{' '}
                        {tasksIn([row], i)
                          .map(t => t.item.title)
                          .join(', ')}
                      </>
                    ) : (
                      wholeHours(hours)
                    )}
                  </span>
                )}
              </span>
            ),
        )}
        {b > a && (
          <span
            className="absolute h-0.5"
            style={{
              left: `${firstWeek * weekWidth}%`,
              width: `${(lastWeek - firstWeek) * weekWidth}%`,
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
});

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
      data-edge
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
        data-due={item.dueDate}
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
        data-due={item.dueDate}
        aria-label={label}
        onClick={onOpen}
      >
        {item.title}
      </button>
    </>
  );
}
