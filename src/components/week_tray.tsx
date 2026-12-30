import {useDraggable} from '@dnd-kit/core';
import {ChevronDown} from 'lucide-react';
import {memo, useMemo, useState} from 'react';
import {removeSession, updateSession} from '../actions';
import {fmtDuration} from '../format';
import type {Lookups} from '../hooks';
import {blockKeys} from '../keyboard';
import {picksFor} from '../model/picks';
import {isItemDone, plannedHours} from '../model/selectors';
import type {Allocation, ISODate} from '../model/types';
import {useStore} from '../store';
import {useUi} from '../ui';
import {HoursInput} from './hours_input';
import {PlanMenu} from './to_plan_card';
import {Popover, PopoverContent, PopoverTrigger} from './ui/popover';

/**
 * What's picked for the week and has no day yet: it stays here until it's
 * dragged onto a day, given one with Place, or dropped from the week.
 */
export const WeekTray = memo(function WeekTray({
  start,
  lookups,
}: {
  start: ISODate;
  lookups: Lookups;
}) {
  const allocations = useStore(s => s.data.allocations);
  const picks = useMemo(
    () => picksFor(allocations, start),
    [allocations, start],
  );
  return (
    <section
      aria-label="No day yet"
      className="flex max-h-1/2 shrink-0 flex-col border-t border-line p-1 @xl:max-h-none @xl:w-60 @xl:border-t-0 @xl:border-l"
    >
      <h3 className="label flex items-baseline px-1.5 pt-1 pb-0.5">
        No day yet
        {picks.length > 0 && (
          <span className="ml-auto font-normal text-dim tabular-nums">
            {fmtDuration(plannedHours(picks))}
          </span>
        )}
      </h3>
      {picks.length === 0 ? (
        <p className="px-1.5 pb-1 text-[12px] text-dim">
          Pick tasks for the week with +, then drag them from here onto a day.
        </p>
      ) : (
        <ul className="scroll-thin min-h-0 space-y-px overflow-y-auto">
          {picks.map(a => (
            <PickBlock key={a.id} pick={a} lookups={lookups} />
          ))}
        </ul>
      )}
    </section>
  );
});

function stop(e: {stopPropagation(): void}) {
  e.stopPropagation();
}

function PickBlock({pick, lookups}: {pick: Allocation; lookups: Lookups}) {
  const {attributes, listeners, setNodeRef, isDragging} = useDraggable({
    id: `alloc:${pick.id}`,
    data: {kind: 'alloc', alloc: pick},
  });
  const [placing, setPlacing] = useState(false);
  const item = lookups.item(pick.itemId);
  if (!item) return null;
  const open = () => useUi.getState().openItem(item.id);
  const drop = () =>
    removeSession(pick.id, `Dropped “${item.title}” from the week`);
  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-block
      onKeyDown={blockKeys({open, remove: drop})}
      className={`cursor-grab touch-manipulation rounded-md border-l-2 bg-raised py-0.5 pr-1 pl-1.5 leading-tight active:cursor-grabbing ${isDragging ? 'opacity-30' : ''}`}
      style={{borderLeftColor: lookups.color(item)}}
    >
      <div className="flex items-center gap-1">
        <button
          className="min-w-0 flex-1 truncate text-left"
          onClick={open}
          title="Open task details"
        >
          {isItemDone(item) && <span className="text-ok">✓ </span>}
          {item.title}
        </button>
        <HoursInput
          value={pick.plannedHours}
          title="Hours picked for the week"
          onChange={h =>
            h
              ? updateSession(pick.id, {plannedHours: h}, 'Hours changed')
              : drop()
          }
          className="text-[11px]"
        />
      </div>
      <div className="flex items-center text-[10px] text-dim">
        <span className="min-w-0 flex-1 truncate">
          {lookups.project(item.projectId)?.name}
        </span>
        <Popover open={placing} onOpenChange={setPlacing}>
          <PopoverTrigger asChild>
            <button
              className="btn-ghost flex items-center gap-0.5 px-1 text-[11px]"
              aria-label={`Place “${item.title}” on a day`}
              onPointerDown={stop}
            >
              Place <ChevronDown size={11} aria-hidden />
            </button>
          </PopoverTrigger>
          {/* A press in the menu isn't the start of a drag. */}
          <PopoverContent align="end" onPointerDown={stop} onTouchStart={stop}>
            <PlanMenu
              item={item}
              remaining={pick.plannedHours}
              pick={pick}
              onDone={() => setPlacing(false)}
            />
          </PopoverContent>
        </Popover>
        <button
          className="btn-ghost px-1 hover:text-danger"
          aria-label={`Drop “${item.title}” from the week`}
          title="Drop from the week"
          onPointerDown={stop}
          onClick={drop}
        >
          ×
        </button>
      </div>
    </li>
  );
}
