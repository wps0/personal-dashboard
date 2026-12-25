/**
 * @fileoverview The long-term plan (`#/plan`): the coming weeks' hours against
 * your capacity, and when each project is due. `#/plan/<monday>` opens a week.
 */

import {ChevronLeft, ChevronRight, Menu, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {setProjectDates} from '../actions';
import {CapacityNote, WeekCapacity} from '../components/capacity_note';
import {PlanChart, type MovedProject} from '../components/plan_chart';
import {
  AreaToggles,
  OVER_FILL,
  PlanKey,
  busiest,
  dueIn,
  quiet,
  weekRange,
  wholeHours,
} from '../components/plan_parts';
import {
  PLAN_LENGTHS_WEEKS,
  PLAN_PHONE_WEEKS,
  PLAN_STEP_WEEKS,
  PLAN_WAIT_ROWS,
  PLAN_WEEKS,
} from '../config';
import {useLookups, useMediaQuery, useSidebarShown, useToday} from '../hooks';
import {useNavTarget} from '../keyboard';
import {
  MONDAY,
  addDays,
  daysBetween,
  isISODate,
  monthName,
  shortDate,
  startOfWeek,
} from '../model/dates';
import {
  canWait,
  horizon,
  pastWeeks,
  planSummary,
  planWeeks,
  usualHours,
  type PlanRow,
  type PlanWeek,
} from '../model/horizon';
import type {ISODate} from '../model/types';
import {everyWeekCapacity} from '../model/week_capacity';
import {href, navigate} from '../router';
import {useStore} from '../store';
import {useUi} from '../ui';

/** The rows and weeks shown, with only the areas counted in the weeks. */
function usePlan(from: ISODate, n: number, moving: MovedProject | null) {
  const today = useToday();
  const stored = useStore(s => s.data.projects);
  const items = useStore(s => s.data.items);
  const allocations = useStore(s => s.data.allocations);
  const areas = useStore(s => s.data.areas);
  const planCapacity = useStore(s => s.data.settings.planCapacity);
  const own = useStore(s => s.data.settings.weekCapacity);
  const hidden = useUi(s => s.planHidden);
  const lookups = useLookups();
  return useMemo(() => {
    // While a project's date is dragged, everything shows how it would be.
    const projects = moving
      ? stored.map(p => (p.id === moving.id ? {...p, ...moving} : p))
      : stored;
    const rows = horizon({projects, items, allocations}, today, from, n);
    const counted = rows.filter(r => !hidden.includes(r.project.areaId));
    const sessions = allocations.filter(a => {
      const item = lookups.item(a.itemId);
      const area = item && lookups.project(item.projectId)?.areaId;
      return !area || !hidden.includes(area);
    });
    const usual = usualHours(sessions, today);
    const capacity = everyWeekCapacity({planCapacity}, usual);
    const weeks = planWeeks(counted, areas, from, n, capacity, own);
    return {
      today,
      rows,
      counted,
      weeks,
      capacity,
      usual,
      past: pastWeeks(sessions, today),
      summary: planSummary(weeks, today),
    };
  }, [
    stored,
    moving,
    items,
    allocations,
    areas,
    planCapacity,
    own,
    hidden,
    lookups,
    today,
    from,
    n,
  ]);
}

export function PlanView({week}: {week?: string}) {
  const phone = useMediaQuery('(max-width: 639px)');
  const today = useToday();
  const thisWeek = startOfWeek(today, MONDAY);
  // Weeks gone by aren't planned; a link to one opens the plan alone.
  const open =
    week && isISODate(week) && week >= thisWeek
      ? startOfWeek(week, MONDAY)
      : undefined;
  return phone ? (
    <PlanList open={open} thisWeek={thisWeek} />
  ) : (
    <PlanPage open={open} thisWeek={thisWeek} />
  );
}

function PlanPage({open, thisWeek}: {open?: ISODate; thisWeek: ISODate}) {
  const [length, setLength] = useState<number>(PLAN_WEEKS);
  const [from, setFrom] = useState(() =>
    open && daysBetween(thisWeek, open) >= PLAN_WEEKS * 7 ? open : thisWeek,
  );
  const go = (d: ISODate) => {
    const monday = startOfWeek(d, MONDAY);
    setFrom(monday > thisWeek ? monday : thisWeek);
  };
  const step = PLAN_STEP_WEEKS * 7;
  useNavTarget({
    next: () => go(addDays(from, step)),
    prev: () => go(addDays(from, -step)),
    today: () => go(thisWeek),
    goTo: go,
  });
  const [moving, setMoving] = useState<MovedProject | null>(null);
  const {today, rows, counted, weeks, capacity, usual, past, summary} = usePlan(
    from,
    length,
    moving,
  );
  // Beside the plan, the sidebar always shows a week, so that opening one
  // moves nothing. Hidden, or with no room for it, a week opens over the plan.
  const wide = useMediaQuery('(min-width: 1280px)');
  const [shown, toggleShown] = useSidebarShown('plan');
  const beside = wide && shown;
  const opened = weeks.findIndex(w => w.start === open);
  const inPanel = opened < 0 && beside ? 0 : opened;
  const close = () => navigate({name: 'plan'});
  const toggleSidebar = () => {
    if (wide && (beside || opened < 0)) toggleShown();
    if (inPanel >= 0) close();
    else if (!wide) navigate({name: 'plan', week: from});
  };
  return (
    <div className="relative flex h-full overflow-hidden">
      <div className="scroll-thin min-w-0 flex-1 overflow-y-auto px-6 pb-10">
        <div className="flex items-start gap-6 pt-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-[17px] leading-tight font-semibold text-strong">
              {summary.main}
            </h1>
            <p className="mt-0.5 text-[13px] text-dim">
              {summary.rest} <CapacityNote usual={usual} past={past} />
            </p>
          </div>
          <div className="shrink-0">
            <div className="flex items-center justify-end gap-1">
              <button
                className="icon-btn disabled:opacity-40"
                aria-label="Earlier weeks"
                disabled={from === thisWeek}
                onClick={() => go(addDays(from, -step))}
              >
                <ChevronLeft size={16} />
              </button>
              <button className="btn-ghost" onClick={() => go(thisWeek)}>
                Today
              </button>
              <button
                className="icon-btn"
                aria-label="Later weeks"
                onClick={() => go(addDays(from, step))}
              >
                <ChevronRight size={16} />
              </button>
              <div className="ml-3 flex">
                {PLAN_LENGTHS_WEEKS.map(l => (
                  <button
                    key={l.weeks}
                    aria-pressed={l.weeks === length}
                    onClick={() => setLength(l.weeks)}
                    className={`border-b-2 px-2 py-0.5 ${l.weeks === length ? 'border-accent text-strong' : 'border-transparent text-dim hover:text-fg'}`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <button
                className="icon-btn ml-2"
                onClick={toggleSidebar}
                aria-label={
                  inPanel >= 0 ? 'Hide the sidebar' : 'Show the sidebar'
                }
                aria-expanded={inPanel >= 0}
                title={inPanel >= 0 ? 'Hide the sidebar' : 'Show the sidebar'}
              >
                <Menu size={18} />
              </button>
            </div>
            <PlanKey />
          </div>
        </div>
        <PlanChart
          rows={rows}
          weeks={weeks}
          today={today}
          open={weeks[inPanel]?.start}
          onMoving={setMoving}
        />
      </div>
      {inPanel >= 0 && (
        <WeekPanel
          week={weeks[inPanel]}
          index={inPanel}
          rows={counted}
          capacity={capacity}
          onClose={beside ? undefined : close}
        />
      )}
    </div>
  );
}

function WeekPanel({
  week,
  index,
  rows,
  capacity,
  onClose,
}: {
  week: PlanWeek;
  index: number;
  rows: PlanRow[];
  /** Of weeks without their own. */
  capacity?: number;
  /** Set when it's over the plan, not beside it. */
  onClose?(): void;
}) {
  const areas = useLookups();
  const openItem = useUi(s => s.openItem);
  const due = dueIn(rows, week, addDays(week.start, 7));
  const needs = busiest(rows, index);
  return (
    <aside
      className={`scroll-thin w-80 shrink-0 overflow-y-auto border-l border-line bg-panel px-5 py-6 ${onClose ? 'absolute inset-y-0 right-0 z-30 shadow-2xl' : ''}`}
    >
      <div className="flex items-start">
        <h2 className="flex-1 text-[18px] leading-tight font-semibold text-strong">
          {weekRange(week.start)}
        </h2>
        {onClose && (
          <button
            className="icon-btn -mt-1"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <p className="mt-1 text-[14px] text-fg">
        <b className="text-strong">{wholeHours(week.need)}</b> estimated
        {week.over > 0
          ? `, ${wholeHours(week.over)} overallocated.`
          : week.capacity === undefined
            ? '.'
            : ` of a ${wholeHours(week.capacity)} capacity.`}
      </p>
      <WeekCapacity key={week.start} week={week} capacity={capacity} />
      {week.over > 0 && <CanWait week={week.start} />}
      {due.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold text-strong">Due</h3>
          <ul className="mt-1">
            {due.map(i => (
              <li key={i.id}>
                <button
                  className="group flex w-full gap-2 py-1 text-left"
                  onClick={() => openItem(i.id)}
                >
                  <span className="min-w-0 flex-1 truncate text-fg group-hover:underline">
                    {i.title}
                  </span>
                  <span className="text-dim">{shortDate(i.dueDate!)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {needs.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold text-strong">Hours by project</h3>
          <ul className="mt-1">
            {needs.map(r => (
              <li key={r.project.id} className="flex items-center gap-2 py-1">
                <span className="w-20 shrink-0">
                  <span
                    className="block h-2.5"
                    style={{
                      width: `${(r.weeks[index] / needs[0].weeks[index]) * 100}%`,
                      background: quiet(
                        areas.area(r.project.areaId)?.color ??
                          'var(--color-dim)',
                      ),
                    }}
                  />
                </span>
                <a
                  className="min-w-0 flex-1 truncate text-fg hover:underline"
                  href={href({name: 'projects', id: r.project.id})}
                >
                  {r.project.name}
                </a>
                <span className="text-dim tabular-nums">
                  {wholeHours(r.weeks[index])}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <a
        className="btn-primary mt-6"
        href={href({name: 'week', week: week.start})}
      >
        Plan this week
      </a>
    </aside>
  );
}

/** What a too full week can do without, each a tap away from starting later. */
function CanWait({week}: {week: ISODate}) {
  const today = useToday();
  const projects = useStore(s => s.data.projects);
  const items = useStore(s => s.data.items);
  const allocations = useStore(s => s.data.allocations);
  const hidden = useUi(s => s.planHidden);
  const found = useMemo(
    () =>
      canWait(
        {
          projects: projects.filter(p => !hidden.includes(p.areaId)),
          items,
          allocations,
        },
        today,
        week,
      ).slice(0, PLAN_WAIT_ROWS),
    [projects, items, allocations, hidden, today, week],
  );
  if (!found.length) return null;
  const next = addDays(week, 7);
  return (
    <>
      <h3 className="mt-6 font-semibold text-strong">What can wait</h3>
      <ul className="mt-1 divide-y divide-line">
        {found.map(({project, saved}) => (
          <li key={project.id} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1 truncate text-fg">
              {project.name}
            </span>
            <button
              className="btn"
              title={`${project.name} starts on ${shortDate(next)}`}
              onClick={() => setProjectDates(project, {startDate: next})}
            >
              Start later, −{wholeHours(saved)}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** On a phone: the weeks as a list, each opening to its hours by project. */
function PlanList({open, thisWeek}: {open?: ISODate; thisWeek: ISODate}) {
  const {counted, weeks, capacity, usual, past, summary} = usePlan(
    thisWeek,
    PLAN_PHONE_WEEKS,
    null,
  );
  const max = Math.max(1, ...weeks.map(w => Math.max(w.need, w.capacity ?? 0)));
  const pct = (hours: number) => `${(hours / max) * 100}%`;
  return (
    <div className="h-full overflow-y-auto pb-24 text-[15px]">
      <div className="px-4 pt-4 pb-1">
        <h1 className="text-[20px] leading-tight font-semibold text-balance text-strong">
          {summary.main}
        </h1>
        <p className="mt-1.5 text-[14px] text-dim">
          {summary.rest} <CapacityNote usual={usual} past={past} />
        </p>
        <AreaToggles className="mt-2 gap-x-4 [&>label]:min-h-9 [&>label]:text-[14px]" />
      </div>
      <ul>
        {weeks.map((w, i) => {
          const due = dueIn(counted, w, addDays(w.start, 7));
          const month = w.start.slice(0, 7);
          const newMonth = i === 0 || month !== weeks[i - 1].start.slice(0, 7);
          return (
            <li key={w.start}>
              {newMonth && (
                <h2 className="px-4 pt-3 pb-1 font-semibold text-strong">
                  {monthName(month).split(' ')[0]}
                </h2>
              )}
              <button
                className="flex min-h-11 w-full gap-3 px-4 text-left"
                aria-expanded={w.start === open}
                onClick={() =>
                  navigate({
                    name: 'plan',
                    week: w.start === open ? undefined : w.start,
                  })
                }
              >
                <span
                  className={`w-6 pt-1 text-right tabular-nums ${i === 0 ? 'font-semibold text-strong' : 'text-dim'}`}
                >
                  {Number(w.start.slice(8))}
                </span>
                <span className="min-w-0 flex-1 pt-1.5 pb-2">
                  <span className="relative block h-5">
                    <span
                      className="absolute inset-y-0 left-0 flex"
                      style={{width: pct(w.need)}}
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
                        className="absolute inset-y-0"
                        style={{
                          left: pct(w.need - w.over),
                          width: pct(w.over),
                          background: OVER_FILL,
                        }}
                      />
                    )}
                    {w.capacity !== undefined && (
                      <span
                        className="absolute -inset-y-1 border-l-2 border-strong"
                        style={{left: pct(w.capacity)}}
                      />
                    )}
                  </span>
                  {(w.note || due.length > 0) && (
                    <span className="mt-1 block text-[13px] text-fg">
                      {[w.note, ...due.map(d => d.title)]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  )}
                </span>
                <span
                  className={`w-9 pt-1 text-right tabular-nums ${w.over ? 'font-semibold text-strong' : 'text-dim'}`}
                >
                  {wholeHours(w.need)}
                </span>
              </button>
              {w.start === open && (
                <div className="mb-3 pr-4 pl-13 text-[14px]">
                  <WeekCapacity week={w} capacity={capacity} />
                  <ul>
                    {busiest(counted, i).map(r => (
                      <li key={r.project.id} className="flex py-1">
                        <a
                          className="min-w-0 flex-1 truncate"
                          href={href({name: 'projects', id: r.project.id})}
                        >
                          {r.project.name}
                        </a>
                        <span className="text-dim tabular-nums">
                          {wholeHours(r.weeks[i])}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <a
                    className="btn-primary mt-2 h-10"
                    href={href({name: 'week', week: w.start})}
                  >
                    Plan this week
                  </a>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
