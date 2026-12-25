/**
 * @fileoverview The long-term plan's capacity: how it's worked out, and your
 * own number instead, for every week or for one.
 */

import {setPlanCapacity, setWeekCapacity} from '../actions';
import {monthName} from '../model/dates';
import type {PastWeek, PlanWeek} from '../model/horizon';
import {href} from '../router';
import {useStore} from '../store';
import {useUi} from '../ui';
import {BufferedInput} from './buffered';
import {HoursInput} from './hours_input';
import {weekRange, wholeHours} from './plan_parts';
import {Popover, PopoverContent, PopoverTrigger} from './ui/popover';

export function CapacityNote({
  usual,
  past,
}: {
  /** The average of `past`; unset with none. */
  usual?: number;
  past: PastWeek[];
}) {
  const areas = useStore(s => s.data.areas);
  const own = useStore(s => s.data.settings.planCapacity);
  const hidden = useUi(s => s.planHidden);
  const capacity = own ?? usual;
  const left = areas.filter(a => hidden.includes(a.id)).map(a => a.name);
  const weeks = past.length === 1 ? 'full week' : `${past.length} full weeks`;
  return (
    <Popover>
      <PopoverTrigger className="text-fg underline decoration-dotted underline-offset-4 hover:text-strong">
        {capacity === undefined
          ? 'Set your capacity'
          : 'How is capacity worked out?'}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 max-w-[calc(100vw-16px)] space-y-2 px-4 py-3 text-[13px] text-fg"
      >
        <h2 className="text-[15px] font-semibold text-strong">
          {capacity === undefined
            ? 'Your capacity isn’t known yet'
            : `Your capacity is ${wholeHours(capacity)} a week`}
        </h2>
        {usual === undefined ? (
          <p>
            It’s the hours you usually spend in a week, once you’ve checked off
            sessions for one.
          </p>
        ) : (
          <>
            <p>
              {own === undefined
                ? 'That’s what you usually spend: '
                : `You set it yourself. You usually spend ${wholeHours(usual)}: `}
              the average of your last {weeks}. Only sessions you checked off
              count, with the hours they took.
            </p>
            <PastWeeks past={past} average={usual} />
            {past.some(w => !w.hours) && (
              <p>A week with nothing checked off counts as 0h.</p>
            )}
            {left.length > 0 && (
              <p>Left out, as in the chart: {left.join(', ')}.</p>
            )}
          </>
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-line pt-2.5">
          <label className="flex items-center gap-2">
            Your own, for every week
            <HoursInput
              optional
              value={own}
              placeholder={usual === undefined ? '–' : wholeHours(usual)}
              onChange={setPlanCapacity}
              className="field w-16"
            />
          </label>
          {own !== undefined && usual !== undefined && (
            <button
              className="text-accent hover:underline"
              onClick={() => setPlanCapacity(undefined)}
            >
              Use the average ({wholeHours(usual)})
            </button>
          )}
        </div>
        <p className="text-dim">
          For a single week, such as exams or a trip, open that week.
        </p>
      </PopoverContent>
    </Popover>
  );
}

/** One week's own hours and why, in the opened week. */
export function WeekCapacity({
  week,
  capacity,
}: {
  week: PlanWeek;
  /** Of weeks without their own. */
  capacity?: number;
}) {
  const own = useStore(s => s.data.settings.weekCapacity[week.start]);
  return (
    <div className="my-3 flex flex-wrap items-center gap-2 text-[13px] text-dim">
      <label className="flex items-center gap-2">
        Capacity
        <HoursInput
          optional
          value={own?.hours}
          placeholder={capacity === undefined ? '–' : wholeHours(capacity)}
          onChange={hours => setWeekCapacity(week.start, {hours})}
          className="field w-16 text-fg max-sm:h-10"
        />
      </label>
      <BufferedInput
        value={own?.note ?? ''}
        onCommit={note => setWeekCapacity(week.start, {note})}
        placeholder="Why, e.g. exams"
        aria-label="Note for this week"
        className="field min-w-0 flex-1 text-fg max-sm:h-10"
      />
      {own?.hours !== undefined && (
        <button
          className="w-full text-left text-accent hover:underline"
          onClick={() => setWeekCapacity(week.start, {hours: undefined})}
        >
          {capacity === undefined
            ? 'Clear the hours'
            : `Use ${wholeHours(capacity)}, as in other weeks`}
        </button>
      )}
    </div>
  );
}

/**
 * The hours of each week gone by, their average as a line, and the week's
 * Monday, which opens the week in the calendar.
 */
function PastWeeks({past, average}: {past: PastWeek[]; average: number}) {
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
          style={{bottom: `${(average / max) * 100}%`}}
        />
      </div>
      <div className="flex text-center tabular-nums">
        {past.map(w => (
          <a
            key={w.start}
            href={href({name: 'calendar', view: 'week', date: w.start})}
            title={`${weekRange(w.start)}, in the calendar`}
            className="group flex-1 rounded-b-md hover:bg-raised"
          >
            <span className="block text-strong">{Math.round(w.hours)}h</span>
            <span className="block text-[11px] leading-tight text-accent group-hover:underline max-sm:pb-2">
              {Number(w.start.slice(8))}
              <br />
              {monthName(w.start.slice(0, 7)).slice(0, 3)}
            </span>
          </a>
        ))}
      </div>
      <p className="mt-1 text-[12px] text-dim">
        Dates are Mondays; each opens that week in the calendar.
      </p>
    </div>
  );
}
