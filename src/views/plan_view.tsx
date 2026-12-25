/** @fileoverview Prototype (not for merging): the coming months, by project and by week. */

import {
  ChevronLeft,
  ChevronRight,
  Flag,
  GraduationCap,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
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
  shortDate,
  startOfWeek,
  monthName,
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
    '2026-12-28': {hours: 6, note: 'New Year'},
    '2027-01-25': {hours: 30, note: 'Exams'},
    '2027-02-01': {hours: 30, note: 'Exams'},
    '2027-02-15': {hours: 8, note: 'Skiing'},
  },
}));

const h = (x: number) => fmtDuration(Math.round(x));

function usePace(today: ISODate): number {
  const allocations = useStore(s => s.data.allocations);
  return useMemo(() => {
    const from = addDays(today, -56);
    const sum = actualHours(
      allocations.filter(a => a.date >= from && a.date < today),
    );
    return Math.round(sum / 8) || 15;
  }, [allocations, today]);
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
  const all = useMemo(
    () => horizon(data, today, from, zoom, dates),
    [data, today, from, zoom, dates],
  );
  const areas = data.areas;
  const shown = all.filter(r => !hidden.includes(r.project.areaId));
  const weeks = Array.from({length: zoom}, (_, i) => {
    const start = addDays(from, i * 7);
    const byArea = areas.map(a => ({
      color: a.color,
      hours: shown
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
  const common = {
    rows: all,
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
  if (phone) return <PhonePlan {...common} />;
  return (
    <div className="flex h-full">
      <div className="scroll-thin min-w-0 flex-1 overflow-y-auto p-3">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button
            className="icon-btn"
            aria-label="Earlier"
            onClick={() => setFrom(addDays(from, -28))}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            className="btn"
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
          <span className="mx-1 text-[15px] font-semibold text-strong">
            {shortDate(from)} – {shortDate(addDays(from, zoom * 7 - 1))}{' '}
            {addDays(from, zoom * 7 - 1).slice(0, 4)}
          </span>
          <div className="flex rounded-md border border-line p-0.5">
            {ZOOMS.map(z => (
              <button
                key={z.weeks}
                aria-pressed={z.weeks === zoom}
                onClick={() => {
                  setZoom(z.weeks);
                  setOpen(undefined);
                }}
                className={`rounded px-2 py-0.5 text-[12px] ${z.weeks === zoom ? 'bg-raised text-strong' : 'text-dim hover:text-fg'}`}
              >
                {z.label}
              </button>
            ))}
          </div>
          <AreaChips hidden={hidden} setHidden={setHidden} />
          <span className="ml-auto text-[12px] text-dim">
            Your pace: <b className="text-strong">{pace}h a week</b>, the
            average of your last 8
          </span>
        </div>
        <Chart {...common} />
      </div>
      {open !== undefined && <WeekPanel {...common} open={open} />}
    </div>
  );
}

type Week = {
  start: ISODate;
  byArea: {color: string; hours: number}[];
  need: number;
  room: number;
  note?: string;
  over: boolean;
};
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

function AreaChips({hidden, setHidden}: Pick<Common, 'hidden' | 'setHidden'>) {
  const areas = useStore(s => s.data.areas);
  return (
    <div className="flex gap-1">
      {areas.map(a => {
        const on = !hidden.includes(a.id);
        return (
          <button
            key={a.id}
            aria-pressed={on}
            title={on ? `Leave ${a.name} out` : `Count ${a.name}`}
            onClick={() =>
              setHidden(on ? [...hidden, a.id] : hidden.filter(x => x !== a.id))
            }
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] ${on ? 'border-line bg-raised text-fg' : 'border-line text-dim line-through'}`}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{background: on ? a.color : 'var(--color-dim)'}}
            />
            {a.name}
          </button>
        );
      })}
    </div>
  );
}

const LEFT = 'w-60 shrink-0';

function Chart(c: Common) {
  const {rows, weeks, hidden, today, from, zoom, open, setOpen} = c;
  const areas = useStore(s => s.data.areas);
  const days = zoom * 7;
  const pos = (d: ISODate) => (daysBetween(from, d) / days) * 100;
  const max = Math.max(...weeks.map(w => Math.max(w.need, w.room)), 1) * 1.12;
  const months: {key: string; at: number; to: number}[] = [];
  for (let i = 0; i < days; i++) {
    const m = addDays(from, i).slice(0, 7);
    if (months.at(-1)?.key !== m) months.push({key: m, at: i, to: i + 1});
    else months.at(-1)!.to = i + 1;
  }
  const over = weeks.filter(w => w.over);
  const grid = (
    <div className="pointer-events-none absolute inset-0">
      {months.map(m => (
        <span
          key={m.key}
          className="absolute inset-y-0 border-l border-line"
          style={{left: `${(m.at / days) * 100}%`}}
        />
      ))}
      {weeks.map(
        (w, i) =>
          (w.over || i === open) && (
            <span
              key={w.start}
              className={`absolute inset-y-0 ${i === open ? 'bg-accent/10' : 'bg-danger/5'}`}
              style={{left: `${(i / zoom) * 100}%`, width: `${100 / zoom}%`}}
            />
          ),
      )}
      {pos(today) >= 0 && pos(today) <= 100 && (
        <span
          className="absolute inset-y-0 z-10 w-0.5 bg-danger/70"
          style={{left: `${pos(today)}%`}}
        />
      )}
    </div>
  );
  return (
    <div className="rounded-lg border border-line bg-panel">
      <div className="flex border-b border-line">
        <div className={`${LEFT} border-r border-line p-3`}>
          <div className="font-medium text-strong">Hours a week</div>
          <div className="mt-0.5 text-[12px] text-dim">
            What your plans need, against{' '}
            <span className="border-b-2 border-dashed border-fg/60">
              what you can do
            </span>
          </div>
          <div
            className={`mt-2 flex items-start gap-1.5 text-[12px] ${over.length ? 'text-danger' : 'text-ok'}`}
          >
            {over.length > 0 && (
              <TriangleAlert size={14} className="mt-px shrink-0" />
            )}
            {over.length
              ? `${over.length} week${over.length === 1 ? '' : 's'} won’t fit, by ${h(over.reduce((s, w) => s + w.need - w.room, 0))} in all`
              : 'Everything fits'}
          </div>
        </div>
        <div className="relative flex h-36 flex-1 items-end">
          {weeks.map((w, i) => (
            <button
              key={w.start}
              onClick={() => setOpen(open === i ? undefined : i)}
              title={`Week of ${shortDate(w.start)}: ${h(w.need)} needed, ${h(w.room)} to spend`}
              className={`group relative flex h-full flex-1 flex-col justify-end px-[2px] ${i === open ? 'bg-accent/10' : 'hover:bg-raised/60'}`}
            >
              {zoom < 40 && w.need > 0 && (
                <span
                  className={`relative z-10 mx-auto mb-0.5 rounded bg-panel px-0.5 text-center text-[11px] leading-tight tabular-nums ${w.over ? 'font-semibold text-danger' : 'text-dim'}`}
                >
                  {Math.round(w.need)}
                </span>
              )}
              <span
                className="flex flex-col-reverse overflow-hidden rounded-t-[3px]"
                style={{height: `${(w.need / max) * 100}%`}}
              >
                {w.byArea.map(
                  (a, k) =>
                    a.hours > 0 && (
                      <span
                        key={k}
                        style={{background: a.color, flexGrow: a.hours}}
                        className="min-h-px opacity-85"
                      />
                    ),
                )}
              </span>
              <span
                className={`absolute inset-x-0 border-t-2 border-dashed ${w.note ? 'border-warn' : 'border-fg/60'}`}
                style={{bottom: `${(w.room / max) * 100}%`}}
              />
              {w.note && zoom < 40 && (
                <span
                  className="absolute inset-x-0 truncate text-center text-[10px] text-warn"
                  style={{
                    bottom: `calc(${(w.room / max) * 100}% + 3px)`,
                    display: w.need > w.room ? 'none' : undefined,
                  }}
                >
                  {w.note}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      <div className="flex border-b border-line text-[11px] text-dim">
        <div className={`${LEFT} border-r border-line`} />
        <div className="relative h-9 flex-1">
          {months.map(m => (
            <span
              key={m.key}
              className="absolute top-1 truncate pl-1.5 font-medium text-fg"
              style={{
                left: `${(m.at / days) * 100}%`,
                width: `${((m.to - m.at) / days) * 100}%`,
              }}
            >
              {m.to - m.at > 9 ? monthName(m.key).split(' ')[0] : ''}
            </span>
          ))}
          {zoom < 40 &&
            weeks.map((w, i) => (
              <span
                key={w.start}
                className="absolute bottom-0.5 text-center tabular-nums"
                style={{left: `${(i / zoom) * 100}%`, width: `${100 / zoom}%`}}
              >
                {Number(w.start.slice(8))}
              </span>
            ))}
        </div>
      </div>
      {areas.map(a => {
        const mine = rows.filter(r => r.project.areaId === a.id);
        if (!mine.length) return null;
        const off = hidden.includes(a.id);
        return (
          <section key={a.id} className={off ? 'opacity-45' : ''}>
            <div className="flex border-b border-line bg-bg/60">
              <div
                className={`${LEFT} flex items-center gap-2 border-r border-line px-3 py-1`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{background: a.color}}
                />
                <span className="label">{a.name}</span>
                {off && (
                  <span className="text-[11px] text-dim">not counted</span>
                )}
              </div>
              <div className="relative flex-1">{grid}</div>
            </div>
            {mine.map(r => (
              <ProjectRow
                key={r.project.id}
                row={r}
                color={a.color}
                pos={pos}
                days={days}
                from={from}
                today={today}
                zoom={zoom}
              >
                {grid}
              </ProjectRow>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function ProjectRow({
  row,
  color,
  pos,
  days,
  from,
  today,
  zoom,
  children,
}: {
  row: Row;
  color: string;
  pos(d: ISODate): number;
  days: number;
  from: ISODate;
  today: ISODate;
  zoom: number;
  children: ReactNode;
}) {
  const {project, start, due, spent, left, milestones, unknown} = row;
  const box = useRef<HTMLDivElement>(null);
  const setDates = (d: Dates) =>
    usePlan.setState(s => ({
      dates: {...s.dates, [project.id]: {...s.dates[project.id], ...d}},
    }));
  const drag = (what: 'start' | 'due' | 'both') => (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const width = box.current!.clientWidth;
    const move = (ev: globalThis.PointerEvent) => {
      const d = Math.round(((ev.clientX - x0) / width) * days);
      setDates({
        ...(what !== 'due' && {start: addDays(start, d)}),
        ...(what !== 'start' && due && {due: addDays(due, d)}),
      });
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
  // Behind: less done than the time that has passed.
  const gone = due
    ? Math.min(
        1,
        Math.max(
          0,
          daysBetween(start, today) / Math.max(1, daysBetween(start, due)),
        ),
      )
    : 0;
  const behind = due && gone - share > 0.12 && start < today;
  const first = Math.max(0, daysBetween(from, start > today ? start : today));
  const perWeek = due
    ? left /
      Math.max(1, (daysBetween(start > today ? start : today, due) + 1) / 7)
    : 0;
  const near = milestones.filter(
    m => !m.done && pos(m.date) >= 0 && pos(m.date) <= 100,
  );
  return (
    <div className="group/row flex border-b border-line last:border-b-0">
      <a
        href={href({name: 'projects', id: project.id})}
        className={`${LEFT} border-r border-line px-3 py-2 hover:bg-raised`}
      >
        <div className="truncate font-medium text-strong">{project.name}</div>
        <div className="flex gap-1.5 text-[11px] text-dim tabular-nums">
          <span>
            {Math.round(share * 100)}% · {h(left)} left
          </span>
          {behind && <span className="text-warn">· behind</span>}
          {unknown > 0 && (
            <span className="text-warn">· {unknown} without an estimate</span>
          )}
        </div>
      </a>
      <div ref={box} className="relative min-h-[54px] flex-1">
        {children}
        {due && b > a ? (
          <div
            className="absolute top-2 h-6 cursor-grab rounded-md border active:cursor-grabbing"
            onPointerDown={drag('both')}
            style={{
              left: `${a}%`,
              width: `${b - a}%`,
              borderColor: color,
              background: `color-mix(in srgb, ${color} 18%, var(--color-panel))`,
            }}
          >
            <span
              className="absolute inset-y-0 left-0 w-2 cursor-ew-resize"
              onPointerDown={drag('start')}
            />
            <span
              className="absolute inset-y-0 right-0 w-2 cursor-ew-resize"
              onPointerDown={drag('due')}
            />
            {perWeek >= 0.5 && b - a > 9 && (
              <span
                className="pointer-events-none absolute inset-y-0 flex items-center truncate pl-2 text-[11px] font-medium text-strong"
                style={{
                  left: `${Math.max(0, Math.min(60, (((first / days) * 100 - a) / (b - a)) * 100))}%`,
                }}
              >
                {h(perWeek)} a week
              </span>
            )}
          </div>
        ) : !due ? (
          <button
            onClick={() =>
              setDates({start: today, due: addDays(today, 7 * 10)})
            }
            className="absolute top-2 left-2 flex h-6 items-center rounded-md border border-dashed border-dim px-2.5 text-[11px] text-dim hover:border-accent hover:text-fg"
          >
            No dates yet · {h(left)} · click to place it
          </button>
        ) : null}
        {near.map((m, i) => {
          const x = pos(m.date);
          const next = near[i + 1] ? pos(near[i + 1].date) : 100;
          const roomy = next - x > (next > 88 && next < 100 ? 17 : 8);
          const flip = x > 88;
          return (
            <span
              key={m.id}
              title={`${m.title}: ${shortDate(m.date)}`}
              className={`absolute top-[33px] flex items-center gap-1 text-[11px] ${flip ? 'flex-row-reverse' : ''}`}
              style={
                flip
                  ? {right: `calc(${100 - x}% - 6px)`}
                  : {left: `calc(${x}% - 6px)`, maxWidth: `${next - x}%`}
              }
            >
              {m.exam ? (
                <GraduationCap size={13} className="shrink-0 text-danger" />
              ) : (
                <Flag size={12} className="shrink-0 text-warn" />
              )}
              {(roomy || flip) && zoom < 40 && (
                <span className="truncate text-fg">{m.title}</span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function WeekPanel(c: Common & {open: number}) {
  const {weeks, open, setOpen, rows, hidden, today} = c;
  const areas = useStore(s => s.data.areas);
  const w = weeks[open];
  const setOwn = (hours: number) =>
    usePlan.setState(s => ({
      own: {
        ...s.own,
        [w.start]: {hours, note: s.own[w.start]?.note ?? 'Set by you'},
      },
    }));
  const mine = rows
    .filter(r => !hidden.includes(r.project.areaId) && r.weeks[open] > 0.2)
    .sort((a, b) => b.weeks[open] - a.weeks[open]);
  const next = addDays(w.start, 7);
  // What can wait: due at least 4 weeks after this one.
  const slack = mine
    .filter(
      r =>
        r.due &&
        daysBetween(w.start, r.due) > 35 &&
        !r.milestones.some(
          m => !m.done && m.date >= today && daysBetween(w.start, m.date) < 35,
        ),
    )
    .slice(0, 3);
  const due = rows.flatMap(r =>
    hidden.includes(r.project.areaId)
      ? []
      : r.milestones
          .filter(m => !m.done && m.date >= w.start && m.date < next)
          .map(m => ({...m, p: r.project.name})),
  );
  return (
    <aside className="scroll-thin w-80 shrink-0 overflow-y-auto border-l border-line bg-panel p-4">
      <div className="flex items-center">
        <h2 className="flex-1 text-[15px] font-semibold text-strong">
          {shortDate(w.start)} – {shortDate(addDays(w.start, 6))}
        </h2>
        <button
          className="icon-btn"
          aria-label="Close"
          onClick={() => setOpen(undefined)}
        >
          <X size={16} />
        </button>
      </div>
      <div className="mt-2 flex items-end gap-4">
        <div>
          <div className="text-[12px] text-dim">Needed</div>
          <div
            className={`text-[22px] font-semibold tabular-nums ${w.over ? 'text-danger' : 'text-strong'}`}
          >
            {h(w.need)}
          </div>
        </div>
        <div>
          <div className="text-[12px] text-dim">
            You can do{w.note ? ` (${w.note})` : ''}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[22px] font-semibold text-strong tabular-nums">
              {h(w.room)}
            </span>
            <button
              className="icon-btn"
              aria-label="Fewer hours"
              onClick={() => setOwn(Math.max(0, w.room - 2))}
            >
              −
            </button>
            <button
              className="icon-btn"
              aria-label="More hours"
              onClick={() => setOwn(w.room + 2)}
            >
              +
            </button>
          </div>
        </div>
      </div>
      {w.over && (
        <p className="mt-1 text-[12px] text-danger">
          {h(w.need - w.room)} too much.
        </p>
      )}
      {due.length > 0 && (
        <>
          <h3 className="label mt-4 mb-1">Due this week</h3>
          {due.map(m => (
            <div key={m.id} className="flex items-center gap-2 py-1">
              {m.exam ? (
                <GraduationCap size={14} className="text-danger" />
              ) : (
                <Flag size={13} className="text-warn" />
              )}
              <span className="min-w-0 flex-1 truncate text-fg">{m.title}</span>
              <span className="text-[12px] text-dim">{shortDate(m.date)}</span>
            </div>
          ))}
        </>
      )}
      <h3 className="label mt-4 mb-1">Hours by project</h3>
      {mine.map(r => {
        const color = areas.find(a => a.id === r.project.areaId)?.color;
        return (
          <div key={r.project.id} className="py-1">
            <div className="flex">
              <span className="min-w-0 flex-1 truncate text-fg">
                {r.project.name}
              </span>
              <span className="tabular-nums text-dim">{h(r.weeks[open])}</span>
            </div>
            <div className="mt-0.5 h-1.5 rounded-full bg-raised">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.min(100, (r.weeks[open] / Math.max(...mine.map(x => x.weeks[open]))) * 100)}%`,
                  background: color,
                }}
              />
            </div>
          </div>
        );
      })}
      {w.over && slack.length > 0 && (
        <>
          <h3 className="label mt-4 mb-1">What can wait</h3>
          {slack.map(r => (
            <div
              key={r.project.id}
              className="mb-1.5 rounded-md border border-line p-2"
            >
              <div className="text-fg">{r.project.name}</div>
              <div className="text-[12px] text-dim">
                due {shortDate(r.due!)}, {h(r.left)} left
              </div>
              <button
                className="btn mt-1.5"
                disabled={next < today}
                onClick={() =>
                  usePlan.setState(s => ({
                    dates: {
                      ...s.dates,
                      [r.project.id]: {...s.dates[r.project.id], start: next},
                    },
                  }))
                }
              >
                Start after this week (−{h(r.weeks[open])})
              </button>
            </div>
          ))}
        </>
      )}
      <a
        className="btn mt-4 w-full justify-center"
        href={href({name: 'week', week: w.start})}
      >
        Plan this week
      </a>
    </aside>
  );
}

function PhonePlan(c: Common) {
  const {weeks, rows, hidden, setHidden, pace} = c;
  const areas = useStore(s => s.data.areas);
  const [open, setOpen] = useState<number>();
  const max = Math.max(...weeks.map(w => Math.max(w.need, w.room)), 1);
  const over = weeks.filter(w => w.over).length;
  return (
    <div className="h-full overflow-y-auto pb-24 text-[15px]">
      <div className="px-4 pt-3">
        <div className="text-[17px] font-semibold text-strong">
          {over
            ? `${over} of the next ${weeks.length} weeks won’t fit`
            : 'The next weeks fit'}
        </div>
        <div className="mb-2 text-[13px] text-dim">
          against {pace}h a week, your pace lately
        </div>
        <AreaChips hidden={hidden} setHidden={setHidden} />
      </div>
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {weeks.map((w, i) => {
          const next = addDays(w.start, 7);
          const mine = rows.filter(r => !hidden.includes(r.project.areaId));
          const due = mine.flatMap(r =>
            r.milestones.filter(
              m => !m.done && m.date >= w.start && m.date < next,
            ),
          );
          return (
            <li key={w.start}>
              <button
                className="w-full px-4 py-3 text-left"
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? undefined : i)}
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-medium text-strong">
                    {shortDate(w.start)}
                  </span>
                  {w.note && (
                    <span className="text-[13px] text-warn">{w.note}</span>
                  )}
                  <span
                    className={`ml-auto text-[14px] tabular-nums ${w.over ? 'font-semibold text-danger' : 'text-dim'}`}
                  >
                    {h(w.need)}{' '}
                    <span className="font-normal text-dim">of {h(w.room)}</span>
                  </span>
                </div>
                <div className="relative mt-1.5 h-2.5 rounded-full bg-raised">
                  <div
                    className="flex h-full overflow-hidden rounded-full"
                    style={{width: `${(w.need / max) * 100}%`}}
                  >
                    {w.byArea.map(
                      (a, k) =>
                        a.hours > 0 && (
                          <span
                            key={k}
                            style={{background: a.color, flexGrow: a.hours}}
                          />
                        ),
                    )}
                  </div>
                  <span
                    className="absolute -inset-y-1 border-l-2 border-dashed border-fg/70"
                    style={{left: `${(w.room / max) * 100}%`}}
                  />
                </div>
                {due.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-fg">
                    {due.map(m => (
                      <span key={m.id} className="flex items-center gap-1">
                        {m.exam ? (
                          <GraduationCap size={14} className="text-danger" />
                        ) : (
                          <Flag size={12} className="text-warn" />
                        )}
                        {m.title}
                      </span>
                    ))}
                  </div>
                )}
              </button>
              {open === i && (
                <div className="px-4 pb-3 text-[14px]">
                  {mine
                    .filter(r => r.weeks[i] > 0.2)
                    .sort((a, b) => b.weeks[i] - a.weeks[i])
                    .map(r => (
                      <div
                        key={r.project.id}
                        className="flex items-center gap-2 py-1"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            background: areas.find(
                              a => a.id === r.project.areaId,
                            )?.color,
                          }}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {r.project.name}
                        </span>
                        <span className="text-dim tabular-nums">
                          {h(r.weeks[i])}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
