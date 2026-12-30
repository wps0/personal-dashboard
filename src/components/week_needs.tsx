import {useDraggable} from '@dnd-kit/core';
import {memo, useMemo} from 'react';
import {pickForWeek} from '../actions';
import {fmtDuration, URGENCY_CLASS} from '../format';
import {useCapacities, useToday, type Lookups} from '../hooks';
import {blockKeys} from '../keyboard';
import {addDays, dayName, shortDate} from '../model/dates';
import {plannedHours, urgency} from '../model/selectors';
import type {ISODate, Item} from '../model/types';
import {
  weekLoad,
  type ProjectWeek,
  type WeekLoad,
  type WeekNeeds,
  type WeekTask,
} from '../model/week_needs';
import {useStore} from '../store';
import {useUi} from '../ui';
import {unreachable} from '../unreachable';

/** The week's hours against what there is: in words, and as a bar. */
export function WeekMeter({start}: {start: ISODate}) {
  const today = useToday();
  const allocations = useStore(s => s.data.allocations);
  const settings = useStore(s => s.data.settings);
  const ahead = useMemo(
    () =>
      Array.from({length: 7}, (_, i) => addDays(start, i)).filter(
        d => d >= today,
      ),
    [start, today],
  );
  const capacities = useCapacities(ahead);
  const free = [...capacities.values()].reduce((sum, c) => sum + c.total, 0);
  const {hours, picked, room, by, note} = weekLoad(
    {allocations, settings},
    today,
    start,
    free,
  );
  const over = room !== undefined ? hours - room : 0;
  const full = Math.max(hours, room ?? 0) || 1;
  const within = Math.min(hours, room ?? 0);
  const placed = Math.min(hours - picked, within);
  const width = (h: number) => ({width: `${(h / full) * 100}%`});
  return (
    <div
      className="flex max-w-full min-w-0 items-center gap-2.5 text-[12px] whitespace-nowrap text-dim tabular-nums"
      title={
        ahead.length
          ? `${note ? `${note}. ` : ''}The calendar leaves ${fmtDuration(free)} free${ahead.length < 7 ? ' from today on' : ''}. ${by === 'own' ? 'Your own hours are set on the Plan page.' : 'What you usually do is the average of your last weeks.'}`
          : undefined
      }
    >
      <span className="truncate">
        <span className="text-[15px] font-semibold text-strong">
          {fmtDuration(hours)}
        </span>
        {room === undefined ? (
          ' this week'
        ) : over >= 0.25 ? (
          <span className="text-warn">
            , {fmtDuration(over)} more than {roomName(by, room).over}
          </span>
        ) : (
          ` of ${roomName(by, room).within}`
        )}
        {note && ` (${note})`}
      </span>
      {room !== undefined && (
        <span
          aria-hidden
          className="flex h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-raised"
        >
          <span className="bg-accent" style={width(placed)} />
          {/* Picked, with no day yet. */}
          <span className="bg-accent/40" style={width(within - placed)} />
          <span className="bg-warn" style={width(Math.max(0, over))} />
        </span>
      )}
    </div>
  );
}

/** The hours there are, after "2h of" and after "2h more than". */
function roomName(
  by: WeekLoad['by'],
  room: number,
): {within: string; over: string} {
  const hours = fmtDuration(room);
  switch (by) {
    case 'own':
      return {within: `your ${hours}`, over: `your ${hours}`};
    case 'usual':
      return {within: `the ${hours} you usually do`, over: 'you usually do'};
    case 'free':
      return {within: `the ${hours} you have free`, over: 'you have free'};
    default:
      return unreachable(by);
  }
}

/**
 * What the week asks for: its projects with the hours each needs, and under
 * them the tasks to spend those on. A task drags onto a day.
 */
export const NeedList = memo(function NeedList({
  needs,
  start,
  lookups,
  today,
}: {
  needs: WeekNeeds;
  /** The week's Monday. */
  start: ISODate;
  lookups: Lookups;
  today: ISODate;
}) {
  if (!needs.projects.length) return null;
  return (
    <section className="@container">
      <h3 className="label px-1.5 pt-1 pb-0.5">
        The week needs {Math.round(needs.need)}h
      </h3>
      <ul className="grid grid-cols-1 gap-x-4 gap-y-1.5 @xl:grid-cols-2">
        {needs.projects.map(p => (
          <NeedGroup
            key={p.project.id}
            week={p}
            start={start}
            lookups={lookups}
            today={today}
          />
        ))}
      </ul>
    </section>
  );
});

function NeedGroup({
  week,
  start,
  lookups,
  today,
}: {
  week: ProjectWeek;
  start: ISODate;
  lookups: Lookups;
  today: ISODate;
}) {
  const {project, need, has, tasks} = week;
  // Only what the tasks' own hours don't say already.
  const partly = has > 0 && has < need;
  return (
    <li>
      <div className="flex items-baseline gap-2 px-1.5 text-[12px] text-dim">
        <span className="min-w-0 flex-1 truncate">{project.name}</span>
        {need > 0 && (partly || tasks.length > 1) && (
          <span
            className="tabular-nums"
            title="Planned, of the hours it needs this week"
          >
            {partly && `${fmtDuration(has)} of `}
            {fmtDuration(need)}
          </span>
        )}
      </div>
      <ul>
        {tasks.map(t => (
          <NeedRow
            key={t.item.id}
            task={t}
            start={start}
            color={lookups.color(t.item)}
            today={today}
          />
        ))}
      </ul>
    </li>
  );
}

/** "+ 5h": picks the task for the week; which day comes later. */
export function PickButton({
  item,
  start,
  hours,
}: {
  item: Item;
  start: ISODate;
  hours: number;
}) {
  return (
    <button
      className="btn h-6 shrink-0 px-2 text-[12px] tabular-nums"
      aria-label={`Pick “${item.title}” for the week, ${fmtDuration(hours)}`}
      title="Pick it for the week; give it a day later"
      onPointerDown={e => e.stopPropagation()}
      onClick={e => {
        e.stopPropagation();
        pickForWeek(item, start, hours);
      }}
    >
      + {fmtDuration(hours)}
    </button>
  );
}

function NeedRow({
  task: {item, sessions, picks, ask, left},
  start,
  color,
  today,
}: {
  task: WeekTask;
  /** The week's Monday. */
  start: ISODate;
  color: string;
  today: ISODate;
}) {
  const open = () => useUi.getState().openItem(item.id);
  const picked = plannedHours(picks);
  const {attributes, listeners, setNodeRef, isDragging} = useDraggable({
    id: `item:${item.id}`,
    data: {kind: 'item', item, remaining: ask || picked || left},
  });
  const {dueDate} = item;
  const days = [...new Set(sessions.map(a => dayName(a.date)))].join(', ');
  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-block
      onKeyDown={blockKeys({open})}
      onClick={open}
      title="Drag onto a day to plan time · click for details"
      className={`flex h-7 cursor-grab touch-manipulation items-center gap-2 rounded-md border-l-2 px-1.5 hover:bg-raised active:cursor-grabbing ${isDragging ? 'opacity-30' : ''}`}
      style={{borderLeftColor: color}}
    >
      <span className="min-w-0 flex-1 truncate text-strong">{item.title}</span>
      {dueDate && (
        <span
          className={`shrink-0 text-[11px] tabular-nums ${URGENCY_CLASS[urgency(dueDate, today)]}`}
        >
          due{' '}
          {dueDate >= today && dueDate <= addDays(start, 6)
            ? dayName(dueDate)
            : shortDate(dueDate)}
        </span>
      )}
      {days && (
        <span className="shrink-0 text-[12px] text-dim" title="Planned on">
          {days}
        </span>
      )}
      {ask > 0 ? (
        <PickButton item={item} start={start} hours={ask} />
      ) : (
        picked > 0 && (
          <span
            className="shrink-0 px-2 text-[12px] text-ok tabular-nums"
            title="Picked for the week, with no day yet"
          >
            ✓ {fmtDuration(picked)}
          </span>
        )
      )}
    </li>
  );
}
