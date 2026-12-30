import {CalendarDays, CalendarPlus, CircleCheck, Trash2} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {
  completeItem,
  pickForWeek,
  placePick,
  planSession,
  removeSession,
  updateSession,
} from '../../actions';
import {DAY_PLAN_ROWS, PLAN_LENGTHS, PLAN_START_HOURS} from '../../config';
import {fmtDuration} from '../../format';
import {useFreeHours, usePlanDays, useToday} from '../../hooks';
import {shortDate} from '../../model/dates';
import {picksFor, weekOf} from '../../model/picks';
import {backlogItems, defaultAllocationHours} from '../../model/selectors';
import {fromMinutes} from '../../model/time';
import type {Allocation, ISODate, Item} from '../../model/types';
import {useStore} from '../../store';
import {dismissLastStep} from '../../toast';
import {relativeDay, Sheet} from './parts';

function Lengths({value, onPick}: {value: number; onPick(h: number): void}) {
  // The session's own length too, when it isn't one of the usual ones.
  const lengths = PLAN_LENGTHS.includes(value)
    ? PLAN_LENGTHS
    : [...PLAN_LENGTHS, value].sort((a, b) => a - b);
  return (
    <div
      role="radiogroup"
      aria-label="How long"
      className="mb-3 flex gap-2 overflow-x-auto"
    >
      {lengths.map(h => (
        <button
          key={h}
          role="radio"
          aria-checked={h === value}
          onClick={() => onPick(h)}
          className={`h-11 min-w-14 flex-1 rounded-full border px-2 text-[14px] whitespace-nowrap tabular-nums ${h === value ? 'border-accent bg-accent/20 font-semibold text-accent' : 'border-line text-fg'}`}
        >
          {fmtDuration(h)}
        </button>
      ))}
    </div>
  );
}

const STARTS = Array.from(
  {length: PLAN_START_HOURS[1] - PLAN_START_HOURS[0] + 1},
  (_, i) => fromMinutes((PLAN_START_HOURS[0] + i) * 60),
);

/** When on the day: any time, or on an hour. */
function Starts({
  value,
  onPick,
}: {
  value?: string;
  onPick(start?: string): void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Starts at"
      className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4"
    >
      {[undefined, ...STARTS].map(t => (
        <button
          key={t ?? 'any'}
          role="radio"
          aria-checked={t === value}
          onClick={() => onPick(t)}
          className={`h-11 shrink-0 rounded-full border px-3.5 text-[14px] whitespace-nowrap tabular-nums ${t === value ? 'border-accent bg-accent/20 font-semibold text-accent' : 'border-line text-fg'}`}
        >
          {t ?? 'Any time'}
        </button>
      ))}
    </div>
  );
}

/** The days to plan on, each with the room it has for `hours`. */
function Days({
  hours,
  from,
  current,
  onPick,
}: {
  hours: number;
  /** As for {@link usePlanDays}. */
  from?: ISODate;
  /** The day the session is on now, when moving one. */
  current?: ISODate;
  onPick(d: ISODate): void;
}) {
  const today = useToday();
  const days = usePlanDays(from);
  const free = useFreeHours(days);
  return (
    <ul className="-mx-2">
      {days.map(d => {
        const room = free.get(d) ?? 0;
        return (
          <li key={d}>
            <button
              onClick={() => onPick(d)}
              disabled={d === current}
              className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left active:bg-raised disabled:opacity-50"
            >
              <CalendarPlus size={18} className="text-dim" aria-hidden />
              <span className="flex-1 text-strong">
                {relativeDay(d, today)}
                {d === current && (
                  <span className="text-dim"> · it’s here now</span>
                )}
              </span>
              <span
                className={`text-[13px] tabular-nums ${room >= hours ? 'text-ok' : room > 0 ? 'text-warn' : 'text-dim'}`}
              >
                {room > 0 ? `${fmtDuration(room)} free` : 'full'}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Planning without dragging: how long, and which day; each day says how much
 * room it has (green when the session fits, amber when it doesn't). In a
 * week's planning (`week`, its Monday) the days are that week's, and it can
 * have no day yet; `pick` is what to give a day of once it's picked.
 */
export function PlanSheet({
  item,
  week,
  pick,
  onClose,
}: {
  item: Item;
  week?: ISODate;
  pick?: Allocation;
  onClose(): void;
}) {
  const today = useToday();
  const left = useStore(
    s =>
      backlogItems(s.data, today).find(b => b.item.id === item.id)?.remaining,
  );
  const remaining = pick ? pick.plannedHours : left;
  const [hours, setHours] = useState(() => defaultAllocationHours(remaining));
  const [start, setStart] = useState<string>();
  // The last change's Undo would lie over the days.
  useEffect(dismissLastStep, []);
  return (
    <Sheet
      title="Plan"
      subtitle={
        <>
          {item.title}
          {remaining !== undefined &&
            ` · ${fmtDuration(remaining)} ${pick ? 'with no day yet' : 'left to plan'}`}
        </>
      }
      onClose={onClose}
    >
      <Lengths value={hours} onPick={setHours} />
      {week && <Starts value={start} onPick={setStart} />}
      <Days
        hours={hours}
        from={week}
        onPick={d => {
          const message = `Planned “${item.title}” for ${relativeDay(d, today).replace(/^To/, 'to')}`;
          if (pick) placePick(pick, d, hours, {message, start});
          else planSession(item.id, d, hours, message, {start});
          onClose();
        }}
      />
      {(pick || week) && (
        <div className="-mx-2 mt-1 border-t border-line pt-1">
          {pick ? (
            <button
              className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-danger active:bg-raised"
              onClick={() => {
                removeSession(pick.id, `Dropped “${item.title}” from the week`);
                onClose();
              }}
            >
              <Trash2 size={18} aria-hidden />
              Drop from the week
            </button>
          ) : (
            <button
              className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-strong active:bg-raised"
              onClick={() => {
                pickForWeek(item, week!, hours);
                onClose();
              }}
            >
              <CalendarDays size={18} className="text-dim" aria-hidden />
              {week === weekOf(today)
                ? 'This week'
                : `Week of ${shortDate(week!)}`}
              , no day yet
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

/**
 * A planned session's choices: its length, another day, completing its task,
 * or taking it off the plan. What dragging and the hover buttons do on desktop.
 */
export function SessionSheet({
  alloc,
  item,
  onClose,
}: {
  alloc: Allocation;
  item: Item;
  onClose(): void;
}) {
  const today = useToday();
  return (
    <Sheet
      title={item.title}
      subtitle="Change its length, or move it"
      onClose={onClose}
    >
      <Lengths
        value={alloc.plannedHours}
        onPick={h =>
          updateSession(alloc.id, {plannedHours: h}, 'Session length changed')
        }
      />
      <Days
        hours={alloc.plannedHours}
        current={alloc.date}
        onPick={d => {
          updateSession(
            alloc.id,
            {date: d},
            `Moved “${item.title}” to ${relativeDay(d, today).replace(/^To/, 'to')}`,
          );
          onClose();
        }}
      />
      <div className="-mx-2 mt-1 border-t border-line pt-1">
        <button
          className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left active:bg-raised"
          onClick={() => {
            completeItem(item);
            onClose();
          }}
        >
          <CircleCheck size={18} className="text-ok" aria-hidden />
          Mark the whole task complete
        </button>
        <button
          className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-danger active:bg-raised"
          onClick={() => {
            removeSession(alloc.id);
            onClose();
          }}
        >
          <Trash2 size={18} aria-hidden />
          Remove from the plan
        </button>
      </div>
    </Sheet>
  );
}

/**
 * Planning onto a day from the day's side: what's picked for its week, then
 * the tasks that still need time. A tap plans one there.
 */
export function DayPlanSheet({day, onClose}: {day: ISODate; onClose(): void}) {
  const today = useToday();
  useEffect(dismissLastStep, []);
  const days = useMemo(() => [day], [day]);
  const room = useFreeHours(days).get(day) ?? 0;
  const items = useStore(s => s.data.items);
  const allocations = useStore(s => s.data.allocations);
  const projects = useStore(s => s.data.projects);
  const backlog = useMemo(
    () => backlogItems({items, allocations, projects}, today),
    [items, allocations, projects, today],
  );
  const picks = picksFor(allocations, weekOf(day)).flatMap(pick => {
    const item = items.find(i => i.id === pick.itemId);
    return item ? [{item, pick, remaining: pick.plannedHours}] : [];
  });
  const picked = new Set(picks.map(p => p.item.id));
  const rows: {item: Item; remaining?: number; pick?: Allocation}[] = [
    ...picks,
    ...backlog.filter(b => !picked.has(b.item.id)),
  ];
  const on = relativeDay(day, today).replace(/^To/, 'to');
  return (
    <Sheet
      title={`Plan for ${on}`}
      subtitle={room > 0 ? `${fmtDuration(room)} free` : 'The day is full'}
      onClose={onClose}
    >
      {rows.length === 0 && (
        <p className="py-3 text-dim">Nothing is waiting to be planned.</p>
      )}
      <ul className="-mx-2">
        {rows.slice(0, DAY_PLAN_ROWS).map(({item, remaining, pick}) => {
          const hours = defaultAllocationHours(remaining);
          return (
            <li key={pick?.id ?? item.id}>
              <button
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-1 text-left active:bg-raised"
                onClick={() => {
                  const message = `Planned “${item.title}” for ${on}`;
                  if (pick) placePick(pick, day, hours, {message});
                  else planSession(item.id, day, hours, message);
                  onClose();
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-strong">
                    {item.title}
                  </span>
                  <span className="block truncate text-[13px] text-dim">
                    {pick && 'Picked for the week · '}
                    {projects.find(p => p.id === item.projectId)?.name}
                  </span>
                </span>
                <span
                  className={`text-[13px] tabular-nums ${room >= hours ? 'text-ok' : 'text-warn'}`}
                >
                  {fmtDuration(hours)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
