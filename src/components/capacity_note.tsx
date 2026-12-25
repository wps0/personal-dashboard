/** @fileoverview How the long-term plan's capacity is worked out, on request. */

import {shortDate} from '../model/dates';
import type {PastWeek} from '../model/horizon';
import {useStore} from '../store';
import {useUi} from '../ui';
import {wholeHours} from './plan_parts';
import {Popover, PopoverContent, PopoverTrigger} from './ui/popover';

export function CapacityNote({
  capacity,
  past,
}: {
  /** The average of `past`; unset with none. */
  capacity?: number;
  past: PastWeek[];
}) {
  const areas = useStore(s => s.data.areas);
  const hidden = useUi(s => s.planHidden);
  if (capacity === undefined) return null;
  const left = areas.filter(a => hidden.includes(a.id)).map(a => a.name);
  return (
    <Popover>
      <PopoverTrigger className="text-fg underline decoration-dotted underline-offset-4 hover:text-strong">
        How is capacity worked out?
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 max-w-[calc(100vw-16px)] space-y-2 px-4 py-3 text-[13px] text-fg"
      >
        <h2 className="text-[15px] font-semibold text-strong">
          Your capacity is {wholeHours(capacity)} a week
        </h2>
        <p>
          That’s what you usually spend: the average of your last{' '}
          {past.length === 1 ? 'full week' : `${past.length} full weeks`}. Only
          sessions you checked off count, with the hours they took.
        </p>
        <PastWeeks past={past} capacity={capacity} />
        {past.some(w => !w.hours) && (
          <p>A week with nothing checked off counts as 0h.</p>
        )}
        {left.length > 0 && (
          <p>Left out, as in the chart: {left.join(', ')}.</p>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** The hours of each week gone by, and their average as a line. */
function PastWeeks({past, capacity}: {past: PastWeek[]; capacity: number}) {
  const max = Math.max(1, ...past.map(w => w.hours));
  return (
    <div>
      <div className="relative flex h-16 items-end border-b border-dim">
        {past.map(w => (
          <span
            key={w.start}
            className="mx-[1.5px] flex-1 rounded-t-[3px] bg-dim/50"
            style={{height: `${(w.hours / max) * 100}%`}}
          />
        ))}
        <span
          className="absolute inset-x-0 border-t-2 border-strong"
          style={{bottom: `${(capacity / max) * 100}%`}}
        />
      </div>
      <div className="flex text-center text-strong tabular-nums">
        {past.map(w => (
          <span key={w.start} className="flex-1">
            {Math.round(w.hours)}
          </span>
        ))}
      </div>
      <div className="flex justify-between text-[12px] text-dim">
        <span>Week of {shortDate(past[0].start)}</span>
        {past.length > 1 && <span>{shortDate(past.at(-1)!.start)}</span>}
      </div>
    </div>
  );
}
