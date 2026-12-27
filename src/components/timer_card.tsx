import {ChevronDown, ChevronRight, Square} from 'lucide-react';
import {useMemo, useState} from 'react';
import {fmtDuration} from '../format';
import {TimerKind} from '../gen/dashboard/data_pb';
import {formatClock, toISODate} from '../model/dates';
import {
  isForgotten,
  lastAt,
  minutesRun,
  nameOf,
  nextAt,
  stretchesOf,
  stretchHours,
  unassigned,
  type TimeFor,
} from '../model/timer';
import {showEnd} from '../model/time';
import type {CalendarEvent, Timer} from '../model/types';
import {useStore} from '../store';
import {
  assignTime,
  describeDay,
  discardTimer,
  stopTimer,
  updateTimer,
} from '../timer';
import {deleteEvent} from '../actions';
import {useUi} from '../ui';
import {BufferedInput} from './buffered';
import {TaskPicker} from './task_picker';
import {TimeSelect} from './time_select';

/**
 * The timer's card: when the running session started and what it's for, and
 * below it the time recorded earlier that's still to be assigned.
 */
export function TimerCard({timer, now}: {timer?: Timer; now: Date}) {
  const timers = useStore(s => s.data.timers);
  const events = useStore(s => s.data.events);
  const waiting = useMemo(() => unassigned(events), [events]);
  const items = useStore(s => s.data.items);
  const others = timers.filter(t => t !== timer);
  return (
    <div className="w-96 p-4">
      {timer && <Running key={timer.id} timer={timer} now={now} />}
      {others.map(t => (
        <div
          key={t.id}
          className="mt-3 flex items-center gap-2 border-t border-line pt-3"
        >
          <span className="min-w-0 flex-1 truncate">
            Also running since {formatClock(new Date(t.startedAt))}
            {nameOf(t, items) && ` · ${nameOf(t, items)}`}
          </span>
          <button className="btn" onClick={() => stopTimer(t)}>
            Stop
          </button>
        </div>
      ))}
      {waiting.length > 0 && (
        <section
          className={timer ? 'mt-4 border-t border-line pt-3' : undefined}
        >
          <h2 className="label mb-1">What was this time for?</h2>
          <ul className="scroll-thin -mx-1 max-h-[26rem] overflow-y-auto px-1">
            {waiting.map((e, i) => (
              <Waiting key={e.id} event={e} first={!timer && i === 0} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Closes the card once there's nothing to time or assign. */
function closeIfDone() {
  const {timers, events} = useStore.getState().data;
  if (!timers.length && !unassigned(events).length)
    useUi.getState().setTimerCard(false);
}

function Running({timer, now}: {timer: Timer; now: Date}) {
  const started = new Date(timer.startedAt);
  const forgotten = isForgotten(timer, now);
  const named = useStore(s => !!nameOf(timer, s.data.items));
  const [endedEarlier, setEndedEarlier] = useState(false);
  const [end, setEnd] = useState<string>();
  const endAt = end && nextAt(end, started);
  const run = minutesRun(timer, now);
  const day = toISODate(started);
  const stop = (at?: Date) => {
    stopTimer(timer, at);
    if (named) useUi.getState().setTimerCard(false);
    else closeIfDone();
  };
  return (
    <section>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex-1 text-xl font-semibold text-strong tabular-nums">
          {run ? fmtDuration(run / 60) : '0m'}
        </span>
        <span className="text-dim">
          since{day !== toISODate(now) && ` ${describeDay(day).toLowerCase()},`}
        </span>
        <TimeSelect
          value={formatClock(started)}
          onChange={t =>
            updateTimer(timer.id, {startedAt: lastAt(t, now).toISOString()})
          }
          className="w-20"
          ariaLabel="Started at"
        />
      </div>
      <TimeForFields
        value={timer}
        day={day}
        onChange={to => updateTimer(timer.id, to)}
      />
      {forgotten || endedEarlier ? (
        <div className="mt-3 flex items-center gap-2">
          <span className="flex-1">
            {forgotten ? 'Still running? It ended at' : 'It ended at'}
          </span>
          <TimeSelect
            value={end ?? '--:--'}
            onChange={setEnd}
            className="w-20"
            ariaLabel="Ended at"
          />
          <button
            className="btn-primary"
            disabled={!endAt || endAt > now}
            onClick={() => endAt && stop(endAt)}
          >
            Save
          </button>
        </div>
      ) : null}
      <div className="mt-3 flex items-center gap-1">
        <button
          className="btn-ghost"
          onClick={() => {
            discardTimer(timer.id);
            closeIfDone();
          }}
        >
          discard
        </button>
        {!forgotten && (
          <button
            className="btn-ghost"
            onClick={() => setEndedEarlier(!endedEarlier)}
          >
            {endedEarlier ? 'it’s still going' : 'it ended earlier'}
          </button>
        )}
        <span className="flex-1" />
        {!forgotten && !endedEarlier && (
          <button className="btn-primary" onClick={() => stop()}>
            <Square size={11} fill="currentColor" aria-hidden /> Stop
          </button>
        )}
      </div>
    </section>
  );
}

/** Recorded time that's still to be assigned; a click opens the choice. */
function Waiting({event, first}: {event: CalendarEvent; first: boolean}) {
  const [opened, setOpened] = useState<boolean>();
  const open = opened ?? first;
  const hours = stretchesOf(event).reduce((sum, s) => sum + stretchHours(s), 0);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li className="border-b border-line/60 last:border-0">
      <button
        className="flex w-full items-center gap-1.5 py-2 text-left hover:text-strong"
        aria-expanded={open}
        onClick={() => setOpened(!open)}
      >
        <Chevron size={14} className="shrink-0 text-dim" aria-hidden />
        <span className="flex-1 tabular-nums">
          {describeDay(event.date)}, {event.start} – {showEnd(event.end)}
        </span>
        <span className="text-dim tabular-nums">{fmtDuration(hours)}</span>
      </button>
      {open && (
        <div className="pb-3">
          <TimeForFields
            day={event.date}
            onChange={to => {
              assignTime(event, to);
              closeIfDone();
            }}
            once
          />
          <button
            className="btn-ghost mt-1 hover:!text-danger"
            onClick={() => {
              deleteEvent(event);
              closeIfDone();
            }}
          >
            delete this time
          </button>
        </div>
      )}
    </li>
  );
}

type Tab = 'task' | 'event' | 'reserved' | 'work';
const TABS: Record<Tab, {label: string; kind: TimerKind; hint: string}> = {
  task: {label: 'Task', kind: TimerKind.UNSPECIFIED, hint: ''},
  event: {label: 'Event', kind: TimerKind.UNSPECIFIED, hint: 'Title'},
  reserved: {
    label: 'Reserved',
    kind: TimerKind.RESERVED,
    hint: 'Label, e.g. Commute',
  },
  work: {label: 'Work', kind: TimerKind.WORK, hint: 'Note, if you like'},
};

function tabOf(to: TimeFor | undefined): Tab {
  if (!to || to.itemId) return 'task';
  if (to.kind === TimerKind.RESERVED) return 'reserved';
  if (to.kind === TimerKind.WORK) return 'work';
  return to.title ? 'event' : 'task';
}

/**
 * What time is for: a task, an event, reserved time or work. It's changed as
 * you go; with `once`, picking a task or Save decides it.
 */
function TimeForFields({
  value,
  day,
  onChange,
  once = false,
}: {
  value?: TimeFor;
  /** Tasks planned for this day come first. */
  day: string;
  onChange(to: TimeFor): void;
  once?: boolean;
}) {
  const [tab, setTab] = useState(() => tabOf(value));
  const [text, setText] = useState('');
  const planned = usePlannedOn(day);
  const {kind, hint, label} = TABS[tab];
  const pickTab = (t: Tab) => {
    setTab(t);
    if (!once && t !== 'task')
      onChange({itemId: undefined, kind: TABS[t].kind, title: value?.title});
  };
  return (
    <>
      <div
        role="tablist"
        aria-label="What it’s for"
        className="mb-3 flex gap-1"
      >
        {(Object.keys(TABS) as Tab[]).map(t => (
          <button
            key={t}
            role="tab"
            aria-selected={t === tab}
            onClick={() => pickTab(t)}
            className={`rounded-md px-3 py-1 text-[13px] font-medium pointer-coarse:h-11 ${
              t === tab
                ? 'bg-accent/20 text-accent'
                : 'text-dim hover:bg-raised hover:text-fg'
            }`}
          >
            {TABS[t].label}
          </button>
        ))}
      </div>
      {tab === 'task' ? (
        <div className="-ml-7">
          <TaskPicker
            itemId={value?.itemId}
            onPick={itemId =>
              onChange({itemId, kind: TimerKind.UNSPECIFIED, title: undefined})
            }
            onSave={() => useUi.getState().setTimerCard(false)}
            first={planned}
          />
        </div>
      ) : once ? (
        <form
          key={tab}
          className="flex items-center gap-2"
          onSubmit={e => {
            e.preventDefault();
            onChange({
              itemId: undefined,
              kind,
              title: text.trim() || undefined,
            });
          }}
        >
          <input
            autoFocus
            className="field min-w-0 flex-1"
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={hint}
            aria-label={label}
          />
          <button
            className="btn-primary"
            disabled={tab === 'event' && !text.trim()}
          >
            Save
          </button>
        </form>
      ) : (
        <BufferedInput
          key={tab}
          autoFocus
          className="field w-full"
          value={value?.title ?? ''}
          onCommit={title =>
            onChange({
              itemId: undefined,
              kind,
              title: title.trim() || undefined,
            })
          }
          placeholder={hint}
          aria-label={label}
        />
      )}
    </>
  );
}

/** Tasks with a session on `day` that isn't done yet, in its order. */
function usePlannedOn(day: string) {
  const allocations = useStore(s => s.data.allocations);
  const items = useStore(s => s.data.items);
  return useMemo(() => {
    const byId = new Map(items.map(i => [i.id, i]));
    const ids = allocations
      .filter(a => a.date === day && !a.done && !a.forWeek)
      .sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99'))
      .map(a => a.itemId);
    return [...new Set(ids)].flatMap(id => byId.get(id) ?? []);
  }, [allocations, items, day]);
}
