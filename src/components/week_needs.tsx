import {useDraggable} from '@dnd-kit/core';
import {memo, useMemo} from 'react';
import {fmtDuration, URGENCY_CLASS} from '../format';
import {useCapacities, useToday, type Lookups} from '../hooks';
import {blockKeys} from '../keyboard';
import {addDays, dayName, shortDate} from '../model/dates';
import {urgency} from '../model/selectors';
import type {ISODate} from '../model/types';
import {
  weekLoad,
  type ProjectWeek,
  type WeekNeeds,
  type WeekTask,
} from '../model/week_needs';
import {useStore} from '../store';
import {useUi} from '../ui';

/** The week's hours against what there is: in words, and as a bar. */
export function WeekMeter({start}: {start: ISODate}) {
  const today = useToday();
  const allocations = useStore(s => s.data.allocations);
  const ahead = useMemo(
    () =>
      Array.from({length: 7}, (_, i) => addDays(start, i)).filter(
        d => d >= today,
      ),
    [start, today],
  );
  const capacities = useCapacities(ahead);
  const free = [...capacities.values()].reduce((sum, c) => sum + c.total, 0);
  const {hours, room, by} = weekLoad(allocations, today, start, free);
  const over = room !== undefined ? hours - room : 0;
  const full = Math.max(hours, room ?? 0) || 1;
  const width = (h: number) => ({width: `${(h / full) * 100}%`});
  return (
    <div
      className="flex min-w-0 items-center gap-2.5 text-[12px] whitespace-nowrap text-dim tabular-nums"
      title={
        ahead.length
          ? `The calendar leaves ${fmtDuration(free)} free${ahead.length < 7 ? ' from today on' : ''}. What you usually do is the average of your last weeks.`
          : undefined
      }
    >
      <span>
        <span className="text-[15px] font-semibold text-strong">
          {fmtDuration(hours)}
        </span>
        {room === undefined ? (
          ' this week'
        ) : over >= 0.25 ? (
          <span className="text-warn">
            , {fmtDuration(over)} more than{' '}
            {by === 'usual' ? 'you usually do' : 'you have free'}
          </span>
        ) : (
          ` of the ${fmtDuration(room)} you ${by === 'usual' ? 'usually do' : 'have free'}`
        )}
      </span>
      {room !== undefined && (
        <span
          aria-hidden
          className="flex h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-raised"
        >
          <span className="bg-accent" style={width(Math.min(hours, room))} />
          <span className="bg-warn" style={width(Math.max(0, over))} />
        </span>
      )}
    </div>
  );
}

/**
 * What the week asks for: its projects with the hours each needs, and under
 * them the tasks to spend those on. A task drags onto a day.
 */
export const NeedList = memo(function NeedList({
  needs,
  end,
  lookups,
  today,
}: {
  needs: WeekNeeds;
  /** The week's last day. */
  end: ISODate;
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
            end={end}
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
  end,
  lookups,
  today,
}: {
  week: ProjectWeek;
  end: ISODate;
  lookups: Lookups;
  today: ISODate;
}) {
  const {project, need, has, tasks} = week;
  return (
    <li>
      <div className="flex items-baseline gap-2 px-1.5 text-[12px] text-dim">
        <span className="min-w-0 flex-1 truncate">{project.name}</span>
        {need > 0 && (
          <span
            className="tabular-nums"
            title="Planned, of the hours it needs this week"
          >
            {has > 0 && `${fmtDuration(has)} of `}
            {fmtDuration(need)}
          </span>
        )}
      </div>
      <ul>
        {tasks.map(t => (
          <NeedRow
            key={t.item.id}
            task={t}
            end={end}
            color={lookups.color(t.item)}
            today={today}
          />
        ))}
      </ul>
    </li>
  );
}

function NeedRow({
  task: {item, sessions, ask, left},
  end,
  color,
  today,
}: {
  task: WeekTask;
  end: ISODate;
  color: string;
  today: ISODate;
}) {
  const open = () => useUi.getState().openItem(item.id);
  const {attributes, listeners, setNodeRef, isDragging} = useDraggable({
    id: `item:${item.id}`,
    data: {kind: 'item', item, remaining: ask || left},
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
          {dueDate >= today && dueDate <= end
            ? dayName(dueDate)
            : shortDate(dueDate)}
        </span>
      )}
      {days && (
        <span className="shrink-0 text-[12px] text-dim" title="Planned on">
          {days}
        </span>
      )}
      {ask > 0 && (
        <span
          className="w-12 shrink-0 text-right text-[12px] tabular-nums"
          title="Hours to plan for what the project needs"
        >
          {fmtDuration(ask)}
        </span>
      )}
    </li>
  );
}
