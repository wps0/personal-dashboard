/** @fileoverview Prototype (not for merging): the coming months, by project and by week. */

import {ChevronLeft, ChevronRight, X} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import {create} from 'zustand';
import {fmtDuration} from '../format';
import {useMediaQuery, useToday} from '../hooks';
import {
  addDays,
  daysBetween,
  monthName,
  shortDate,
  startOfWeek,
} from '../model/dates';
import {horizon, type Dates, type Row} from '../model/horizon';
import {actualHours} from '../model/selectors';
import type {ISODate} from '../model/types';
import {href} from '../router';
import {useStore} from '../store';

const ZOOMS = [
  {weeks: 13, label: 'Quarter'},
  {weeks: 22, label: 'Semester'},
  {weeks: 52, label: 'Year'},
] as const;

const usePlan = create<{
  dates: Record<string, Dates>;
  /** Weeks with hours of their own, by their Monday. */
  own: Record<ISODate, {hours: number; note: string}>;
}>()(() => ({
  dates: {},
  own: {
    '2026-12-28': {hours: 8, note: 'New Year'},
    '2027-01-25': {hours: 28, note: 'Exams'},
    '2027-02-01': {hours: 28, note: 'Exams'},
    '2027-02-15': {hours: 6, note: 'Skiing'},
  },
}));

const h = (x: number) => fmtDuration(Math.round(x));
/** An area's colour, quieter: solid, so weeks side by side don't show seams. */
const quiet = (color: string) =>
  `color-mix(in srgb, ${color} 60%, var(--color-bg))`;

const HATCH =
  'repeating-linear-gradient(135deg, var(--color-danger) 0 3px, color-mix(in srgb, var(--color-danger) 45%, transparent) 3px 6px)';

function usePace(today: ISODate): number {
  const allocations = useStore(s => s.data.allocations);
  return useMemo(() => {
    const from = addDays(today, -56);
    return (
      Math.round(
        actualHours(allocations.filter(a => a.date >= from && a.date < today)) /
          8,
      ) || 15
    );
  }, [allocations, today]);
}

interface Week {
  start: ISODate;
  byArea: {id: string; color: string; hours: number}[];
  need: number;
  room: number;
  note?: string;
  over: boolean;
}

/** What the plan comes to, in a sentence or two. */
function verdict(
  weeks: Week[],
  today: ISODate,
  pace: number,
): {main: ReactNode; rest: string} {
  const over = weeks.filter(w => w.over);
  if (!over.length) {
    const top = weeks.reduce((a, b) => (b.need > a.need ? b : a));
    return {
      main: 'Your plans fit.',
      rest: `The busiest week is the one of ${shortDate(top.start)}, with ${h(top.need)} of its ${h(top.room)} capacity.`,
    };
  }
  const i = weeks.indexOf(over[0]);
  let j = i;
  while (weeks[j + 1]?.over) j++;
  const run = weeks.slice(i, j + 1);
  const later = over.slice(run.length);
  const also =
    later.length === 0
      ? 'After that, everything fits.'
      : later.length === 1
        ? `The week of ${shortDate(later[0].start)}${later[0].note ? ` (${later[0].note.toLowerCase()})` : ''} is too full as well, by ${h(later[0].need - later[0].room)}.`
        : `${later.length} later weeks are too full as well.`;
  if (run.length === 1)
    return {
      main: (
        <>
          The week of {shortDate(run[0].start)} needs {h(run[0].need)}. Its
          capacity is {h(run[0].room)}.
        </>
      ),
      rest: also,
    };
  const need = Math.round(run.reduce((s, w) => s + w.need, 0) / run.length);
  const until = shortDate(addDays(run.at(-1)!.start, 6));
  const when =
    run[0].start <= today
      ? `Until ${until}`
      : `From ${shortDate(run[0].start)} to ${until}`;
  return {
    main: (
      <>
        {when} your plans need {need}h a week. Your capacity is {pace}h.
      </>
    ),
    rest: `That’s ${h(run.reduce((s, w) => s + w.need - w.room, 0))} over in all. ${also}`,
  };
}

export function PlanView() {
  const phone = useMediaQuery('(max-width: 639px)');
  const today = useToday();
  const data = useStore(s => s.data);
  const {dates, own} = usePlan();
  const pace = usePace(today);
  const [zoom, setZoom] = useState<number>(phone ? 13 : 22);
  const [from, setFrom] = useState(startOfWeek(today, 1));
  const [hidden, setHidden] = useState<string[]>(['work']);
  const [open, setOpen] = useState<number>();
  const rows = useMemo(
    () => horizon(data, today, from, zoom, dates),
    [data, today, from, zoom, dates],
  );
  const counted = rows.filter(r => !hidden.includes(r.project.areaId));
  const weeks: Week[] = Array.from({length: zoom}, (_, i) => {
    const start = addDays(from, i * 7);
    const byArea = data.areas.map(a => ({
      id: a.id,
      color: a.color,
      hours: counted
        .filter(r => r.project.areaId === a.id)
        .reduce((s, r) => s + r.weeks[i], 0),
    }));
    const need = byArea.reduce((s, a) => s + a.hours, 0);
    const room = own[start]?.hours ?? pace;
    return {
      start,
      byArea,
      need,
      room,
      note: own[start]?.note,
      over: need - room > 0.5,
    };
  });
  const say = verdict(weeks, today, pace);
  const common = {
    rows,
    weeks,
    hidden,
    setHidden,
    today,
    from,
    zoom,
    pace,
    open,
    setOpen,
  };
  if (phone) return <PhonePlan {...common} say={say} />;
  return (
    <div className="flex h-full">
      <div className="scroll-thin min-w-0 flex-1 overflow-y-auto px-6 pb-10">
        <div className="flex items-start gap-6 pt-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-[17px] leading-tight font-semibold text-strong">
              {say.main}
            </h1>
            <p className="mt-0.5 text-[13px] text-dim">{say.rest}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              className="icon-btn"
              aria-label="Earlier"
              onClick={() => setFrom(addDays(from, -28))}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="btn-ghost"
              onClick={() => setFrom(startOfWeek(today, 1))}
            >
              Today
            </button>
            <button
              className="icon-btn"
              aria-label="Later"
              onClick={() => setFrom(addDays(from, 28))}
            >
              <ChevronRight size={16} />
            </button>
            <div className="ml-3 flex">
              {ZOOMS.map(z => (
                <button
                  key={z.weeks}
                  aria-pressed={z.weeks === zoom}
                  onClick={() => {
                    setZoom(z.weeks);
                    setOpen(undefined);
                  }}
                  className={`border-b-2 px-2 py-0.5 ${z.weeks === zoom ? 'border-accent text-strong' : 'border-transparent text-dim hover:text-fg'}`}
                >
                  {z.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <Chart {...common} />
      </div>
      {open !== undefined && <WeekPanel {...common} open={open} />}
    </div>
  );
}

interface Common {
  rows: Row[];
  weeks: Week[];
  hidden: string[];
  setHidden(h: string[]): void;
  today: ISODate;
  from: ISODate;
  zoom: number;
  pace: number;
  open?: number;
  setOpen(i: number | undefined): void;
}

const LEFT = 'w-52 shrink-0 pr-4';
const LEFT_WIDTH = 208;
/** One hour's height in a project's row. */
const HOUR = 6;
/** Lines a row's milestone names may take, and one's height. */
const NAME_LINES = 3;
const NAME_HEIGHT = 15;

function Chart(c: Common) {
  const {rows, weeks, hidden, setHidden, today, from, zoom, open, setOpen} = c;
  const areas = useStore(s => s.data.areas);
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) =>
      setWidth(e.contentRect.width - LEFT_WIDTH),
    );
    seen.observe(frame.current!);
    return () => seen.disconnect();
  }, []);
  const days = zoom * 7;
  const pos = (d: ISODate) => (daysBetween(from, d) / days) * 100;
  const max = Math.max(...weeks.map(w => Math.max(w.need, w.room)), 1) * 1.1;
  const pct = (x: number) => (x / max) * 100;
  const months: {key: string; at: number; to: number}[] = [];
  for (let i = 0; i < days; i++) {
    const m = addDays(from, i).slice(0, 7);
    if (months.at(-1)?.key !== m) months.push({key: m, at: i, to: i + 1});
    else months.at(-1)!.to = i + 1;
  }
  // The capacity line, stepping from week to week.
  const line = weeks
    .map(
      (w, i) =>
        `${i ? 'L' : 'M'}${i},${100 - pct(w.room)} L${i + 1},${100 - pct(w.room)}`,
    )
    .join(' ');
  const wide = zoom < 40;
  const grid = (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {open !== undefined && (
        <span
          className="absolute inset-y-0 bg-raised"
          style={{left: `${(open / zoom) * 100}%`, width: `${100 / zoom}%`}}
        />
      )}
      {weeks.map(
        (w, i) =>
          w.over && (
            <span
              key={w.start}
              className="absolute inset-y-0 bg-danger/8"
              style={{left: `${(i / zoom) * 100}%`, width: `${100 / zoom}%`}}
            />
          ),
      )}
      {months.slice(1).map(m => (
        <span
          key={m.key}
          className="absolute inset-y-0 border-l border-line"
          style={{left: `${(m.at / days) * 100}%`}}
        />
      ))}
      {pos(today) >= 0 && pos(today) <= 100 && (
        <span
          className="absolute inset-y-0 border-l border-fg/70"
          style={{left: `${pos(today)}%`}}
        />
      )}
    </div>
  );
  return (
    <div ref={frame}>
      <div className="sticky top-0 z-20 -mx-6 border-b border-line bg-bg px-6 pt-3 pb-1">
        <div className="flex">
          <div className={LEFT} />
          <div className="relative h-5 flex-1 text-[12px] text-dim">
            {months.map(
              m =>
                m.to - m.at > 9 && (
                  <span
                    key={m.key}
                    className="absolute pl-1.5 font-medium text-fg"
                    style={{left: `${(m.at / days) * 100}%`}}
                  >
                    {monthName(m.key)
                      .split(' ')[0]
                      .slice(0, zoom > 40 ? 3 : 9)}
                  </span>
                ),
            )}
          </div>
        </div>

        <div className="flex">
          <div
            className={`${LEFT} flex flex-wrap content-end gap-x-3 gap-y-0.5 text-[12px] text-dim`}
          >
            {areas.map(a => {
              const on = !hidden.includes(a.id);
              return (
                <label key={a.id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setHidden(
                        on ? [...hidden, a.id] : hidden.filter(x => x !== a.id),
                      )
                    }
                  />
                  <span
                    className={`h-2.5 w-2.5 ${on ? '' : 'opacity-30'}`}
                    style={{background: a.color}}
                  />
                  <span className={on ? 'text-fg' : ''}>{a.name}</span>
                </label>
              );
            })}
          </div>
          <div className="relative h-20 flex-1 border-b border-strong/80">
            {grid}
            <div className="absolute inset-0 flex">
              {weeks.map((w, i) => (
                <button
                  key={w.start}
                  onClick={() => setOpen(open === i ? undefined : i)}
                  aria-pressed={open === i}
                  title={`Week of ${shortDate(w.start)}: ${h(w.need)} needed, capacity ${h(w.room)}`}
                  className="group relative h-full flex-1"
                >
                  <span
                    className="absolute inset-x-px bottom-0 flex flex-col-reverse overflow-hidden"
                    style={{height: `${pct(w.need)}%`}}
                  >
                    {w.byArea.map(
                      a =>
                        a.hours > 0 && (
                          <span
                            key={a.id}
                            className="opacity-60 group-hover:opacity-90"
                            style={{background: a.color, flexGrow: a.hours}}
                          />
                        ),
                    )}
                  </span>
                  {w.over && (
                    <span
                      className="absolute inset-x-px"
                      style={{
                        bottom: `${pct(w.room)}%`,
                        height: `${pct(w.need - w.room)}%`,
                        background: HATCH,
                      }}
                    />
                  )}
                  {w.over && wide && (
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
            <svg
              viewBox={`0 0 ${zoom} 100`}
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
            {wide && (
              <span
                className="pointer-events-none absolute right-0 text-[12px] text-fg"
                style={{bottom: `calc(${pct(weeks.at(-1)!.room)}% + 3px)`}}
              >
                capacity {h(weeks.at(-1)!.room)}
              </span>
            )}
          </div>
        </div>
        <div className="flex">
          <div className={LEFT} />
          <div className="relative h-4 flex-1 text-[11px] leading-4 text-dim">
            {weeks.map(
              (w, i) =>
                w.note &&
                weeks[i - 1]?.note !== w.note && (
                  <span
                    key={w.start}
                    className="absolute whitespace-nowrap"
                    style={{left: `${(i / zoom) * 100}%`}}
                  >
                    {w.note}
                  </span>
                ),
            )}
          </div>
        </div>
      </div>
      {areas.map(a => {
        const mine = rows.filter(r => r.project.areaId === a.id);
        const off = hidden.includes(a.id);
        return (
          mine.length > 0 && (
            <section
              key={a.id}
              aria-label={a.name}
              className={off ? 'opacity-40' : ''}
            >
              {mine.map(r => (
                <ProjectRow
                  key={r.project.id}
                  row={r}
                  color={a.color}
                  pos={pos}
                  days={days}
                  today={today}
                  zoom={zoom}
                  width={width}
                >
                  {grid}
                </ProjectRow>
              ))}
            </section>
          )
        );
      })}
    </div>
  );
}

/** A project's hours week by week, on one scale with the others, and what's due. */
function ProjectRow({
  row,
  color,
  pos,
  days,
  today,
  zoom,
  width,
  children,
}: {
  row: Row;
  color: string;
  pos(d: ISODate): number;
  days: number;
  today: ISODate;
  zoom: number;
  /** The chart's width in px. */
  width: number;
  children: ReactNode;
}) {
  const {project, start, due, spent, left, milestones, unknown} = row;
  const box = useRef<HTMLDivElement>(null);
  const setDates = (d: Dates) =>
    usePlan.setState(s => ({
      dates: {...s.dates, [project.id]: {...s.dates[project.id], ...d}},
    }));
  const drag = (what: 'start' | 'due') => (e: PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const width = box.current!.clientWidth;
    const move = (ev: globalThis.PointerEvent) => {
      const d = Math.round(((ev.clientX - x0) / width) * days);
      setDates(
        what === 'start' ? {start: addDays(start, d)} : {due: addDays(due!, d)},
      );
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const a = Math.max(0, pos(start));
  const b = due ? Math.min(100, pos(addDays(due, 1))) : 0;
  const share = spent + left > 0 ? spent / (spent + left) : 0;
  const length = due ? Math.max(1, daysBetween(start, due)) : 1;
  const gone = due
    ? Math.min(1, Math.max(0, daysBetween(start, today) / length))
    : 0;
  const behind =
    due && start < today ? Math.round(((gone - share) * length) / 7) : 0;
  const shown = milestones.filter(
    m => !m.done && pos(m.date) >= 0 && pos(m.date) <= 100,
  );
  // From the last: an earlier name that has no room goes a line lower, so the
  // line down to it passes left of the later names.
  const starts: number[] = [];
  const names = [...shown].reverse().map(m => {
    const x = (pos(m.date) / 100) * width;
    const long = m.title.length * 6.3 + 10;
    const left = Math.min(x - 3, width - long);
    let line = 0;
    while (line < NAME_LINES && (starts[line] ?? Infinity) < left + long)
      line++;
    if (line === NAME_LINES) return {m, x, left, line: -1};
    starts[line] = left;
    return {m, x, left: line ? left + 6 : left, line};
  });
  const top = Math.max(...row.weeks, 0) * HOUR;
  /** Where the bar stands, above the names. */
  const base = 8 + Math.max(1, starts.length) * NAME_HEIGHT;
  return (
    <div className="flex">
      <a
        href={href({name: 'projects', id: project.id})}
        className={`${LEFT} group flex flex-col justify-end`}
        style={{paddingBottom: base - 17}}
      >
        <span className="truncate font-medium text-strong group-hover:underline">
          {project.name}
        </span>
        <span className="text-[12px] text-dim">
          {h(left)} left
          {behind >= 1
            ? `, ${behind} week${behind === 1 ? '' : 's'} behind`
            : ''}
          {unknown > 0 ? `, ${unknown} with no estimate` : ''}
        </span>
      </a>
      <div
        ref={box}
        className="group/row relative flex-1"
        style={{height: Math.max(54, top + base + 10)}}
      >
        {children}
        {row.weeks.map((x, i) => {
          const from = Math.max((i / zoom) * 100, a);
          const to = Math.min(((i + 1) / zoom) * 100, due ? b : 100);
          return (
            x > 0.05 &&
            to > from && (
              <span
                key={i}
                className="absolute"
                style={{
                  left: `${from}%`,
                  width: `calc(${to - from}% + 0.5px)`,
                  height: x * HOUR,
                  bottom: base,
                  background: quiet(color),
                }}
              />
            )
          );
        })}
        {due && b > a && (
          <span
            className="absolute h-0.5"
            style={{
              left: `${a}%`,
              width: `${b - a}%`,
              bottom: base - 1,
              background: color,
            }}
          >
            <span
              onPointerDown={drag('start')}
              title="Drag to start later or earlier"
              className="absolute -top-2 left-0 h-[18px] w-1.5 cursor-ew-resize rounded-sm opacity-0 group-hover/row:opacity-100"
              style={{background: color}}
            />
            <span
              onPointerDown={drag('due')}
              title="Drag to move the end"
              className="absolute -top-2 right-0 h-[18px] w-1.5 cursor-ew-resize rounded-sm opacity-0 group-hover/row:opacity-100"
              style={{background: color}}
            />
          </span>
        )}
        {!due && (
          <button
            onClick={() => setDates({start: today, due: addDays(today, 70)})}
            className="absolute bottom-5 text-[12px] text-dim underline decoration-dotted underline-offset-4 hover:text-fg"
            style={{left: `calc(${Math.max(0, pos(today))}% + 8px)`}}
          >
            No end date. Place its {h(left)}
          </button>
        )}
        {names.map(({m, x, left, line}) => (
          <span key={m.id} title={`${m.title}, ${shortDate(m.date)}`}>
            {line > 0 && (
              <span
                className="absolute border-l border-dim/60"
                style={{
                  left: x,
                  bottom: base - line * NAME_HEIGHT - 6,
                  height: line * NAME_HEIGHT + 6,
                }}
              />
            )}
            <span
              className={`absolute h-2 w-2 ${m.exam ? 'rotate-45 bg-strong' : 'rounded-full border-2 border-strong bg-bg'}`}
              style={{left: x - 4, bottom: base - 3}}
            />
            {line >= 0 && (
              <span
                className="absolute text-[12px] leading-[15px] whitespace-nowrap text-fg"
                style={{left, bottom: base - 5 - (line + 1) * NAME_HEIGHT}}
              >
                {m.title}
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

function WeekPanel(c: Common & {open: number}) {
  const {weeks, open, setOpen, rows, hidden, today} = c;
  const areas = useStore(s => s.data.areas);
  const w = weeks[open];
  const next = addDays(w.start, 7);
  const setOwn = (hours: number) =>
    usePlan.setState(s => ({
      own: {
        ...s.own,
        [w.start]: {hours, note: s.own[w.start]?.note ?? 'Set by you'},
      },
    }));
  const counted = rows.filter(r => !hidden.includes(r.project.areaId));
  const mine = counted
    .filter(r => r.weeks[open] > 0.2)
    .sort((a, b) => b.weeks[open] - a.weeks[open]);
  const wait = mine
    .filter(
      r =>
        r.due &&
        daysBetween(w.start, r.due) > 35 &&
        !r.milestones.some(
          m => !m.done && m.date >= today && daysBetween(w.start, m.date) < 35,
        ),
    )
    .slice(0, 3);
  const due = counted
    .flatMap(r =>
      r.milestones.filter(m => !m.done && m.date >= w.start && m.date < next),
    )
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  return (
    <aside className="scroll-thin w-80 shrink-0 overflow-y-auto border-l border-line bg-panel px-5 py-6">
      <div className="flex items-start">
        <h2 className="flex-1 text-[18px] leading-tight font-semibold text-strong">
          {shortDate(w.start)} to {shortDate(addDays(w.start, 6))}
        </h2>
        <button
          className="icon-btn -mt-1"
          aria-label="Close"
          onClick={() => setOpen(undefined)}
        >
          <X size={16} />
        </button>
      </div>
      <p className="mt-1 text-[14px] text-fg">
        {w.over ? (
          <>
            Your plans need <b className="text-strong">{h(w.need)}</b>,{' '}
            {h(w.need - w.room)} over capacity.
          </>
        ) : (
          <>
            Your plans need <b className="text-strong">{h(w.need)}</b>. It fits.
          </>
        )}
      </p>
      {w.over && wait.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold text-strong">What can wait</h3>
          <ul className="mt-1 divide-y divide-line">
            {wait.map(r => (
              <li key={r.project.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-fg">
                    {r.project.name}
                  </span>
                  <span className="text-[12px] text-dim">
                    due {shortDate(r.due!)}
                  </span>
                </span>
                <button
                  className="btn"
                  title={`Start it on ${shortDate(next)}`}
                  onClick={() =>
                    usePlan.setState(s => ({
                      dates: {
                        ...s.dates,
                        [r.project.id]: {...s.dates[r.project.id], start: next},
                      },
                    }))
                  }
                >
                  Start later, −{h(r.weeks[open])}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {due.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold text-strong">Due</h3>
          <ul className="mt-1">
            {due.map(m => (
              <li key={m.id} className="flex gap-2 py-1">
                <span className="min-w-0 flex-1 truncate text-fg">
                  {m.title}
                </span>
                <span className="text-dim">{shortDate(m.date)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3 className="mt-6 font-semibold text-strong">Hours by project</h3>
      <ul className="mt-1">
        {mine.map(r => (
          <li key={r.project.id} className="flex items-center gap-2 py-1">
            <span
              className="h-2.5 shrink-0"
              style={{
                width: r.weeks[open] * 7,
                background: areas.find(a => a.id === r.project.areaId)?.color,
                opacity: 0.7,
              }}
            />
            <span className="min-w-0 flex-1 truncate text-fg">
              {r.project.name}
            </span>
            <span className="text-dim tabular-nums">{h(r.weeks[open])}</span>
          </li>
        ))}
      </ul>
      <h3 className="mt-6 font-semibold text-strong">
        Capacity{w.note ? ` (${w.note})` : ''}
      </h3>
      <div className="mt-1 flex items-center gap-2">
        <button
          className="btn"
          aria-label="Fewer hours"
          onClick={() => setOwn(Math.max(0, w.room - 2))}
        >
          −
        </button>
        <span className="w-12 text-center text-[16px] font-semibold text-strong tabular-nums">
          {h(w.room)}
        </span>
        <button
          className="btn"
          aria-label="More hours"
          onClick={() => setOwn(w.room + 2)}
        >
          +
        </button>
        <span className="text-[12px] text-dim">this week only</span>
      </div>
      <a
        className="btn-primary mt-6 inline-flex"
        href={href({name: 'week', week: w.start})}
      >
        Plan this week
      </a>
    </aside>
  );
}

function PhonePlan(c: Common & {say: {main: ReactNode; rest: string}}) {
  const {weeks, rows, hidden, today, say} = c;
  const [open, setOpen] = useState<number>();
  const max = Math.max(...weeks.map(w => Math.max(w.need, w.room)), 1);
  const counted = rows.filter(r => !hidden.includes(r.project.areaId));
  return (
    <div className="h-full overflow-y-auto pb-24 text-[15px]">
      <div className="px-4 pt-4 pb-3">
        <h1 className="text-[22px] leading-tight font-semibold tracking-tight text-balance text-strong">
          {say.main}
        </h1>
        <p className="mt-1.5 text-[14px] text-dim">{say.rest}</p>
      </div>
      <ul>
        {weeks.map((w, i) => {
          const next = addDays(w.start, 7);
          const due = counted.flatMap(r =>
            r.milestones.filter(
              m => !m.done && m.date >= w.start && m.date < next,
            ),
          );
          const month =
            i === 0 || w.start.slice(0, 7) !== weeks[i - 1].start.slice(0, 7);
          return (
            <li key={w.start}>
              {month && (
                <h2 className="px-4 pt-3 pb-1 font-semibold text-strong">
                  {monthName(w.start.slice(0, 7)).split(' ')[0]}
                </h2>
              )}
              <button
                className="flex w-full gap-3 px-4 text-left"
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? undefined : i)}
              >
                <span
                  className={`w-6 pt-1 text-right tabular-nums ${w.start <= today && today < next ? 'font-semibold text-strong' : 'text-dim'}`}
                >
                  {Number(w.start.slice(8))}
                </span>
                <span className="min-w-0 flex-1 pb-2">
                  <span className="relative block h-5">
                    <span
                      className="absolute inset-y-0 left-0 flex"
                      style={{width: `${(w.need / max) * 100}%`}}
                    >
                      {w.byArea.map(
                        a =>
                          a.hours > 0 && (
                            <span
                              key={a.id}
                              className="opacity-60"
                              style={{background: a.color, flexGrow: a.hours}}
                            />
                          ),
                      )}
                    </span>
                    {w.over && (
                      <span
                        className="absolute inset-y-0"
                        style={{
                          left: `${(w.room / max) * 100}%`,
                          width: `${((w.need - w.room) / max) * 100}%`,
                          background: HATCH,
                        }}
                      />
                    )}
                    <span
                      className="absolute -inset-y-1 border-l-2 border-strong"
                      style={{left: `${(w.room / max) * 100}%`}}
                    />
                  </span>
                  {(due.length > 0 || w.note) && (
                    <span className="mt-1 block text-[13px] text-fg">
                      {[w.note, ...due.map(m => m.title)]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  )}
                  {open === i && (
                    <span className="mt-1 block text-[14px]">
                      {counted
                        .filter(r => r.weeks[i] > 0.2)
                        .sort((a, b) => b.weeks[i] - a.weeks[i])
                        .map(r => (
                          <span key={r.project.id} className="flex py-0.5">
                            <span className="min-w-0 flex-1 truncate">
                              {r.project.name}
                            </span>
                            <span className="text-dim tabular-nums">
                              {h(r.weeks[i])}
                            </span>
                          </span>
                        ))}
                    </span>
                  )}
                </span>
                <span
                  className={`w-9 pt-1 text-right tabular-nums ${w.over ? 'font-semibold text-strong' : 'text-dim'}`}
                >
                  {h(w.need)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
