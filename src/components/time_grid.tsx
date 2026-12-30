import {ALL_DAY_COLLAPSED_ITEMS, CALENDAR_HOUR_PX} from '../config';
import {DragCancel, holdDrag} from '../drag_cancel';
import {ChevronDown, ChevronUp} from 'lucide-react';
import {sameProps} from '../same_props';
import {
  DndContext,
  DragOverlay,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  pointerWithin,
} from '@dnd-kit/core';
import {
  clicksSuppressed,
  ghostUnderPointer,
  suppressClicks,
  useDragSensors,
} from '../dnd';
import {create} from 'zustand';
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {eventTitle} from '../event_title';
import {fmtDuration, fmtWorkSpan} from '../format';
import {
  useCapacities,
  useDaySessions,
  useLookups,
  useSlide,
  useToday,
  type Lookups,
} from '../hooks';
import {plannedOnDay} from '../model/capacity';
import {dayName} from '../model/dates';
import {isPick, onDays} from '../model/picks';
import {eventsByDay, shownEvent} from '../model/recurrence';
import {
  datesOf,
  eventLength,
  movedPiece,
  piecesByDay,
  piecesOf,
  resizedTimes,
  selectedTimes,
  timesFrom,
  type DayPiece,
  type EventPiece,
  type EventTimes,
} from '../model/pieces';
import {isReserved} from '../model/reserved';
import {
  committedHours,
  defaultAllocationHours,
  dueByDay,
  hoursOnDay,
  isItemDone,
} from '../model/selectors';
import {
  endLabel,
  endMinutes,
  fromMinutes,
  layoutSpans,
  showEnd,
  snap,
  toMinutes,
} from '../model/time';
import {
  type Allocation,
  type CalendarEvent,
  type ISODate,
  type Item,
  type WorkSpan,
} from '../model/types';
import {isHoursOnly, spansOn} from '../model/work';
import {href} from '../router';
import {eventStyle} from '../event_colors';
import {useStore} from '../store';
import {blockKey, draftAt, useUi} from '../ui';
import {CapacityBadge} from './capacity_badge';
import {DueChip} from './due_chip';
import {GoogleTaskChip} from './google_task';
import {useGoogleTasks} from '../google/use_google_tasks';
import type {GTask} from '../google/tasks';
import {
  GoogleChip,
  GoogleTimedBlock,
  useCloseMissingCard,
} from './google_event';
import {noGoogleEvents, useGoogleEvents} from '../google/use_google_events';
import {layoutAllDay} from '../google/spans';
import {shownEndMin, type GEvent} from '../google/events';
import {scrollWhileDragging} from './edge_scroll';
import {dragOverHours} from './hours_drag';
import {DraftEditor, EventEditor, useDraftLook} from './event_editor';
import {BlockLabel, blockTextClass} from './block_label';
import {Popover, PopoverAnchor, PopoverContent, useBeside} from './ui/popover';
import {
  backToWeek,
  deleteEvent,
  placePick,
  planSession,
  removeSession,
  toggleSession,
  updateEvent,
  updateSession,
} from '../actions';
import {blockKeys} from '../keyboard';

interface Props {
  days: ISODate[];
  /** Pixel height of one hour. */
  hourHeight?: number;
  /** Hour to scroll to initially. */
  scrollToHour?: number;
  /** Clicking a day number in the header (e.g. to open the day view). */
  onDayClick?(date: ISODate): void;
}

type Drag =
  /** A task from beside the grid: dropped, it makes a session. */
  | {kind: 'item'; item: Item; remaining?: number}
  | {kind: 'alloc'; alloc: Allocation}
  /** A task's deadline: dropped, it makes a session (the deadline stays). */
  | {kind: 'due'; item: Item; hours: number}
  /** An event: a piece of it in the hours, or its chip in the all-day row. */
  | {kind: 'event'; event: CalendarEvent; piece?: EventPiece}
  | {kind: 'reserved'; event: CalendarEvent; piece: EventPiece};

const EMPTY: never[] = [];

/** Where a dragged block would land: at minute `at` of `date`. */
interface Landing {
  date: ISODate;
  at: number;
  /** What it covers: an event past midnight is in two days' columns. */
  pieces: DayPiece[];
  /** Its times, for the preview's label. */
  start: string;
  end: string;
}

/**
 * Where a block being dragged over a day column would land. Kept outside React
 * state so pointer moves re-render only the preview, not the grid.
 */
const useDropPreview = create<{drag: Drag | null; landing: Landing | null}>(
  () => ({drag: null, landing: null}),
);
const NO_PREVIEW = {drag: null, landing: null};
const DAY_MIN = 24 * 60;

/** A dragged block's length in minutes; an all-day event becomes an hour. */
function dragLength(drag: Drag): number {
  if (drag.kind === 'item')
    return Math.round(defaultAllocationHours(drag.remaining) * 60);
  if (drag.kind === 'alloc') return Math.round(hoursOnDay(drag.alloc) * 60);
  if (drag.kind === 'due') return Math.round(drag.hours * 60);
  return drag.piece ? eventLength(drag.event) : 60;
}

/** An event dropped at minute `at` of `date`: the whole of it moves with the piece held. */
function droppedTimes(
  drag: Extract<Drag, {event: CalendarEvent}>,
  date: ISODate,
  at: number,
): EventTimes {
  return drag.piece
    ? movedPiece(drag.piece, date, at)
    : timesFrom(date, at, dragLength(drag));
}

function landingOf(drag: Drag, date: ISODate, at: number): Landing {
  if ('event' in drag) {
    const times = droppedTimes(drag, date, at);
    return {...times, date, at, pieces: piecesOf(times)};
  }
  const end = at + dragLength(drag);
  return {
    date,
    at,
    pieces: [{date, start: at, end, wraps: false, tail: false}],
    start: fromMinutes(at),
    end: fromMinutes(end),
  };
}

/** "22:00 – 02:00" */
function timesLabel({start, end}: Pick<EventTimes, 'start' | 'end'>): string {
  return `${start} – ${showEnd(end)}`;
}

function clientY(e: Event | null): number {
  if (!e) return 0;
  if ('touches' in e) return (e as TouchEvent).touches[0]?.clientY ?? 0;
  return (e as PointerEvent).clientY;
}

/**
 * Google-Calendar-style day columns: an all-day row, then an hour grid with
 * events and time-blocked task sessions. Click or drag on empty grid to create
 * an event; drag blocks to move them; drag their bottom edge to resize.
 */
export function TimeGrid({
  days,
  hourHeight = CALENDAR_HOUR_PX,
  scrollToHour = 7,
  onDayClick,
}: Props) {
  const shared = useContext(SharedGridDnd);
  const body = (
    <GridBody
      days={days}
      hourHeight={hourHeight}
      scrollToHour={scrollToHour}
      onDayClick={onDayClick}
    />
  );
  return shared ? (
    body
  ) : (
    <TimeGridDnd hourHeight={hourHeight}>{body}</TimeGridDnd>
  );
}

/** Set inside a TimeGridDnd, so the grid in it uses that drag area. */
const SharedGridDnd = createContext(false);

/**
 * The time grid's dragging: around the grid alone (TimeGrid makes one), or
 * around a page that has more to drag onto the grid, like Home's planned
 * sessions (useSessionDrag). `hourHeight` must be the grid's.
 */
export function TimeGridDnd({
  hourHeight = CALENDAR_HOUR_PX,
  children,
}: {
  hourHeight?: number;
  children: ReactNode;
}) {
  // The DndContext owner must not subscribe to data, or every data change
  // re-renders all draggables. GridBody holds the subscriptions.
  const grab = useRef(0);
  const pointerY = useRef(0);
  const over = useRef<string | null>(null);
  const stopScrolling = useRef<() => void>(undefined);
  const [dragging, setDragging] = useState<Drag | null>(null);

  const sensors = useDragSensors();

  /**
   * Start minute for a drop of `drag` on `date`'s column at the current
   * pointer, or null. Late enough to keep its length within the day.
   */
  const dropStart = (date: string, drag: Drag): number | null => {
    const col = document.querySelector(`[data-col="${date}"]`);
    if (!col) return null;
    const top =
      pointerY.current - grab.current - col.getBoundingClientRect().top;
    // An event may run past midnight; a task's time stays in its day.
    const latest =
      'event' in drag
        ? DAY_MIN - 15
        : Math.floor((DAY_MIN - dragLength(drag)) / 15) * 15;
    return Math.max(0, Math.min(latest, snap((top / hourHeight) * 60)));
  };
  const updatePreview = () => {
    const [zone, date] = over.current?.split('|') ?? [];
    const {drag, landing} = useDropPreview.getState();
    const at = zone === 'col' && drag ? dropStart(date, drag) : null;
    if (!drag || at === null) useDropPreview.setState({landing: null});
    else if (landing?.date !== date || landing.at !== at)
      useDropPreview.setState({landing: landingOf(drag, date, at)});
  };

  const trackOver = (e: DragOverEvent | DragMoveEvent) => {
    over.current = typeof e.over?.id === 'string' ? e.over.id : null;
    updatePreview();
  };

  // Track the real pointer: dnd-kit's delta mixes in scroll compensation that
  // doesn't match the grid's own scroll container.
  const trackPointer = (ev: PointerEvent | TouchEvent) => {
    pointerY.current = clientY(ev);
    updatePreview();
  };
  const stopTracking = () => {
    window.removeEventListener('pointermove', trackPointer);
    window.removeEventListener('touchmove', trackPointer);
    window.removeEventListener('scroll', updatePreview, true);
    stopScrolling.current?.();
    over.current = null;
    useDropPreview.setState(NO_PREVIEW);
  };

  const onDragStart = (e: DragStartEvent) => {
    const drag = e.active.data.current as Drag;
    setDragging(drag);
    useDropPreview.setState({drag});
    useUi.getState().openEvent(null);
    pointerY.current = clientY(e.activatorEvent);
    window.addEventListener('pointermove', trackPointer);
    window.addEventListener('touchmove', trackPointer);
    // Near their edges the hours scroll; keep the preview under the pointer.
    window.addEventListener('scroll', updatePreview, true);
    stopScrolling.current = scrollWhileDragging(() =>
      over.current?.startsWith('col|') ? pointerY.current : null,
    );
    const handle = (e.activatorEvent?.target as Element | null)?.closest(
      '[aria-roledescription="draggable"]',
    );
    // A reserved block is dragged by its label: measure from the block's top.
    const node = drag.kind === 'reserved' ? handle?.parentElement : handle;
    // A block keeps where it was grabbed; anything from outside the hours
    // (the all-day row, a list beside the grid) lands with its top at the
    // pointer.
    grab.current = node?.closest('[data-col]')
      ? pointerY.current - node.getBoundingClientRect().top
      : 0;
  };

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    suppressClicks();
    const {landing} = useDropPreview.getState();
    stopTracking();
    const drag = e.active.data.current as Drag | undefined;
    const target = e.over?.id;
    if (!drag || typeof target !== 'string') return;
    const [zone, date] = target.split('|');
    if (zone === 'tray') {
      // Back beside the grid: planned for that week, on no day.
      if (drag.kind === 'alloc') backToWeek(drag.alloc, date);
      return;
    }
    if (zone === 'strip') {
      // Reserved time always has a time.
      if (drag.kind === 'reserved') return;
      if (drag.kind === 'alloc' && isPick(drag.alloc))
        placePick(drag.alloc, date, hoursOnDay(drag.alloc));
      else if (drag.kind === 'alloc')
        updateSession(drag.alloc.id, {date, start: undefined});
      else if (drag.kind === 'item')
        planSession(drag.item.id, date, defaultAllocationHours(drag.remaining));
      else if (drag.kind === 'due')
        planSession(drag.item.id, date, drag.hours, 'Planned', {quiet: false});
      else updateEvent(drag.event.id, {date, allDay: true});
      return;
    }
    // Where the preview showed it, even if the hours have scrolled since.
    const start = landing?.date === date ? landing.at : dropStart(date, drag);
    if (start === null) return;
    if (drag.kind === 'alloc' && isPick(drag.alloc)) {
      placePick(drag.alloc, date, hoursOnDay(drag.alloc), {
        message: 'Time block added',
        start: fromMinutes(start),
      });
    } else if (drag.kind === 'alloc') {
      updateSession(drag.alloc.id, {date, start: fromMinutes(start)});
    } else if (drag.kind === 'item') {
      planSession(
        drag.item.id,
        date,
        defaultAllocationHours(drag.remaining),
        'Time block added',
        {start: fromMinutes(start)},
      );
    } else if (drag.kind === 'due') {
      planSession(drag.item.id, date, drag.hours, 'Time block added', {
        quiet: false,
        start: fromMinutes(start),
      });
    } else if (drag.kind === 'reserved') {
      // Only that day, like any repeating event dragged on the calendar. The
      // whole event moves, past midnight if that's where it goes.
      updateEvent(
        drag.event.id,
        droppedTimes(drag, date, start),
        'Reserved time moved',
      );
    } else {
      updateEvent(drag.event.id, {
        ...droppedTimes(drag, date, start),
        allDay: false,
      });
    }
  };

  return (
    <DndContext
      accessibility={{
        screenReaderInstructions: {
          draggable:
            'Enter opens, Space marks done, Delete removes, arrow keys move between items. Drag with the mouse or a finger to move.',
        },
      }}
      sensors={sensors}
      // The target is the column under the pointer (the floating copy is
      // hidden over columns, so it can't be used to detect the target).
      collisionDetection={pointerWithin}
      // Its own scrolling is much too fast (see edge_scroll).
      autoScroll={false}
      onDragStart={onDragStart}
      onDragOver={trackOver}
      onDragMove={trackOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => (setDragging(null), suppressClicks(), stopTracking())}
    >
      <DragCancel />
      <SharedGridDnd.Provider value={true}>{children}</SharedGridDnd.Provider>
      <DragOverlay dropAnimation={null} modifiers={[ghostUnderPointer]}>
        {dragging && <DragGhost drag={dragging} />}
      </DragOverlay>
    </DndContext>
  );
}

interface DayData {
  timed: Allocation[];
  untimed: Allocation[];
  events: EventPiece[];
  allDay: CalendarEvent[];
}

type BodyProps = Required<Omit<Props, 'onDayClick'>> &
  Pick<Props, 'onDayClick'>;

function GridBody({days, hourHeight, scrollToHour, onDayClick}: BodyProps) {
  const allocations = useDaySessions();
  const events = useStore(s => s.data.events);
  const items = useStore(s => s.data.items);
  const projects = useStore(s => s.data.projects);
  const workLog = useStore(s => s.data.workLog);
  const hidden = useUi(s => s.hidden);
  const draftElsewhere = useUi(s => !!s.draft && !days.includes(s.draft.date));
  const openEventId = useUi(s => s.openEventId);
  const eventElsewhere = useStore(s => {
    const e = openEventId && shownEvent(s.data.events, openEventId);
    return !!e && !datesOf(e).some(d => days.includes(d));
  });
  const lookups = useLookups();
  const capacities = useCapacities(days);
  const today = useToday();
  const scrollRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({top: scrollToHour * hourHeight});
  }, [scrollToHour, hourHeight]);

  const pieces = useMemo(() => piecesByDay(events, days), [events, days]);

  const google = useGoogleEvents(days);
  const googleTasks = useGoogleTasks(days);
  useCloseMissingCard(google);
  const googleByDay = useMemo(() => {
    const m = new Map<ISODate, {timed: GEvent[]; allDay: GEvent[]}>();
    for (const d of days) {
      const list = google.get(d) ?? noGoogleEvents;
      m.set(d, {
        timed: list.filter(e => !e.allDay),
        allDay: list.filter(e => e.allDay),
      });
    }
    return m;
  }, [google, days]);

  // Multi-day all-day events become one bar across their days.
  const allDay = useMemo(
    () =>
      layoutAllDay(
        days,
        new Map(days.map(d => [d, googleByDay.get(d)!.allDay])),
      ),
    [days, googleByDay],
  );
  const collapsed = useUi(s => s.allDayCollapsed);
  const spanRows = collapsed
    ? Math.min(allDay.lanes, ALL_DAY_COLLAPSED_ITEMS)
    : allDay.lanes;

  const byDay = useMemo(() => {
    const want = new Set(days);
    const showEvents = !hidden.includes('events');
    const visibleAlloc = (a: Allocation) => {
      if (!hidden.length) return true;
      const item = lookups.item(a.itemId);
      const area = item && lookups.project(item.projectId)?.areaId;
      return !area || !hidden.includes(area);
    };
    const m = new Map<ISODate, DayData>();
    for (const d of days)
      m.set(d, {timed: [], untimed: [], events: [], allDay: []});
    for (const a of allocations)
      if (want.has(a.date) && visibleAlloc(a))
        (a.start ? m.get(a.date)!.timed : m.get(a.date)!.untimed).push(a);
    if (showEvents) {
      for (const [d, list] of pieces)
        m.get(d)!.events = list.filter(p => !isReserved(p.event));
      const allDay = events.filter(e => e.allDay);
      for (const [d, list] of eventsByDay(allDay, days))
        m.get(d)!.allDay = list;
    }
    return m;
  }, [allocations, events, pieces, days, hidden, lookups]);
  const due = useMemo(
    () => dueByDay(days, {items, projects}, hidden),
    [days, items, projects, hidden],
  );

  const cols = `3.5rem repeat(${days.length}, minmax(0, 1fr))`;
  const slide = useSlide(days[0]);

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden select-none">
      {draftElsewhere && <OffscreenDraft />}
      {eventElsewhere && <OffscreenEvent eventId={openEventId!} />}
      <div
        key={`h${days[0]}`}
        className={`grid shrink-0 ${slide}`}
        style={{gridTemplateColumns: cols}}
      >
        <div />
        {days.map(d => {
          const day = byDay.get(d)!;
          const planned = plannedOnDay(
            [...day.timed, ...day.untimed],
            capacities.get(d)!,
          );
          const isToday = d === today;
          return (
            <div
              key={d}
              className="@container flex flex-col items-center pt-1.5 pb-1"
            >
              <span
                className={`text-[12px] font-medium ${isToday ? 'text-accent' : 'text-dim'}`}
              >
                {dayName(d)}
              </span>
              <button
                onClick={() => onDayClick?.(d)}
                className={`flex h-10 w-10 items-center justify-center rounded-full text-[22px] tabular-nums transition-colors duration-150 active:scale-95 ${
                  isToday
                    ? 'bg-accent text-on-accent'
                    : 'text-strong hover:bg-raised'
                }`}
              >
                {Number(d.slice(8))}
              </button>
              <CapacityBadge
                date={d}
                planned={planned}
                info={capacities.get(d)!}
                isPast={d < today}
              />
            </div>
          );
        })}
      </div>
      <div
        key={`s${days[0]}`}
        className={`grid shrink-0 border-b border-line ${slide}`}
        style={{gridTemplateColumns: cols}}
      >
        <AllDayGutter rows={spanRows + 1} />
        {/* Day dividers behind the spanning bars. */}
        {spanRows > 0 &&
          days.map((d, i) => (
            <div
              key={`line${d}`}
              aria-hidden
              className="border-l border-line"
              style={{gridColumn: i + 2, gridRow: `1 / span ${spanRows}`}}
            />
          ))}
        {allDay.spans
          .filter(s => s.lane < spanRows)
          .map(s => (
            <div
              key={s.ev.key}
              className="z-[1] min-w-0 px-0.5 pt-0.5"
              style={{
                gridColumn: `${s.start + 2} / ${s.end + 3}`,
                gridRow: s.lane + 1,
              }}
            >
              <GoogleChip
                ev={s.ev}
                variant="span"
                before={s.before}
                after={s.after}
              />
            </div>
          ))}
        {days.map((d, i) => (
          <Strip
            key={d}
            date={d}
            row={spanRows + 1}
            spanRows={spanRows}
            hiddenSpans={
              allDay.spans.filter(
                s => s.lane >= spanRows && s.start <= i && i <= s.end,
              ).length
            }
            allocs={byDay.get(d)!.untimed}
            events={byDay.get(d)!.allDay}
            google={allDay.singles.get(d)!}
            tasks={googleTasks.get(d) ?? EMPTY}
            due={due.get(d)!}
            today={today}
            lookups={lookups}
          />
        ))}
      </div>
      <div
        ref={scrollRef}
        data-hours
        className="scroll-thin relative min-h-0 flex-1 overflow-y-auto"
      >
        <div
          key={`g${days[0]}`}
          className={`grid ${slide}`}
          style={{gridTemplateColumns: cols, height: 24 * hourHeight}}
        >
          <div className="relative">
            {Array.from({length: 24}, (_, h) => (
              <span
                key={h}
                className="absolute right-2 -translate-y-1/2 text-[10px] text-dim tabular-nums"
                style={{top: h * hourHeight}}
              >
                {h > 0 ? `${String(h).padStart(2, '0')}:00` : ''}
              </span>
            ))}
          </div>
          {days.map(d => {
            const day = byDay.get(d)!;
            return (
              <Column
                key={d}
                date={d}
                isToday={d === today}
                timed={day.timed.length ? day.timed : EMPTY}
                events={day.events.length ? day.events : EMPTY}
                reserved={pieces.get(d)!.filter(p => isReserved(p.event))}
                // Hours logged alone have no time of day to draw.
                worked={spansOn(workLog, d).filter(s => !isHoursOnly(s))}
                google={googleByDay.get(d)!.timed}
                hourHeight={hourHeight}
                lookups={lookups}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Draft moved to a date this grid doesn't show (e.g. via its date picker): keep the editor open. */
function OffscreenDraft() {
  return (
    <Popover open onOpenChange={o => !o && useUi.getState().setDraft(null)}>
      <PopoverAnchor className="absolute top-2 right-1/2 h-0 w-0" />
      <PopoverContent sheet side="bottom">
        <DraftEditor />
      </PopoverContent>
    </Popover>
  );
}

/** The open event moved to a date this grid doesn't show: keep its editor open, as for the draft. */
function OffscreenEvent({eventId}: {eventId: string}) {
  return (
    <Popover open onOpenChange={o => !o && useUi.getState().openEvent(null)}>
      <PopoverAnchor className="absolute top-2 right-1/2 h-0 w-0" />
      <PopoverContent sheet side="bottom">
        <EventEditor eventId={eventId} />
      </PopoverContent>
    </Popover>
  );
}

const Strip = memo(function Strip(props: {
  date: ISODate;
  /** Grid row: below the spanning bars. */
  row: number;
  /** Rows of spanning bars shown above (they count towards the collapsed limit). */
  spanRows: number;
  /** Spanning bars over this day hidden by collapsing. */
  hiddenSpans: number;
  allocs: Allocation[];
  events: CalendarEvent[];
  google: GEvent[];
  /** Google Tasks due this day. */
  tasks: GTask[];
  /** Tasks due this day. */
  due: Item[];
  today: ISODate;
  lookups: Lookups;
}) {
  const {
    date,
    row,
    spanRows,
    hiddenSpans,
    allocs,
    events,
    google,
    tasks,
    due,
    today,
    lookups,
  } = props;
  const {setNodeRef, isOver} = useDroppable({id: `strip|${date}`});
  const hasDraft = useUi(s => !!s.draft?.allDay && s.draft.date === date);
  const collapsed = useUi(s => s.allDayCollapsed);
  const chips = [
    ...events.map(e => <AllDayChip key={blockKey(e.id)} event={e} />),
    ...google.map(e => <GoogleChip key={e.key} ev={e} variant="strip" />),
    ...due.map(i => (
      <DraggableDue
        key={`due:${i.id}`}
        item={i}
        lookups={lookups}
        today={today}
      />
    )),
    ...tasks.map(t => (
      <GoogleTaskChip key={`gtask:${t.key}`} task={t} variant="strip" />
    )),
    ...allocs.map(a => <StripChip key={a.id} alloc={a} lookups={lookups} />),
  ];
  const shown = collapsed
    ? chips.slice(0, Math.max(0, ALL_DAY_COLLAPSED_ITEMS - spanRows))
    : chips;
  const more = chips.length - shown.length + hiddenSpans;
  return (
    <div
      ref={setNodeRef}
      onClick={e => {
        if (e.target !== e.currentTarget || clicksSuppressed()) return;
        useUi.getState().setDraft(draftAt(date, 9 * 60, 10 * 60, true));
      }}
      className={`drop-target scroll-thin max-h-24 min-h-7 cursor-pointer space-y-px overflow-y-auto border-l border-line p-0.5 hover:bg-raised/50 ${isOver ? 'is-over bg-accent/10' : ''}`}
      title="Click to add an all-day event"
      style={{gridRow: row}}
    >
      {shown}
      {more > 0 && (
        <button
          className="block w-full rounded px-1.5 text-left text-[11px] font-medium text-dim hover:bg-raised hover:text-fg"
          onClick={() => useUi.getState().setAllDayCollapsed(false)}
        >
          {more} more
        </button>
      )}
      {hasDraft && <DraftChip />}
    </div>
  );
}, sameProps);

/** "all-day" label with the collapse / expand toggle, like Google Calendar's chevron. */
function AllDayGutter({rows}: {rows: number}) {
  const collapsed = useUi(s => s.allDayCollapsed);
  const Icon = collapsed ? ChevronDown : ChevronUp;
  return (
    <div
      style={{gridColumn: 1, gridRow: `1 / span ${rows}`}}
      className="flex flex-col items-end justify-end gap-0.5 pr-1 pb-1 text-[10px] text-dim"
    >
      all-day
      <button
        className="icon-btn h-5 w-5"
        aria-expanded={!collapsed}
        aria-label={
          collapsed ? 'Show all all-day items' : 'Collapse the all-day row'
        }
        title={collapsed ? 'Show all' : 'Collapse'}
        onClick={() => useUi.getState().setAllDayCollapsed(!collapsed)}
      >
        <Icon size={14} />
      </button>
    </div>
  );
}

const AllDayChip = memo(function AllDayChip({event}: {event: CalendarEvent}) {
  const open = useUi(s => s.openEventId === event.id);
  const {attributes, listeners, setNodeRef, isDragging} = useDraggable({
    id: `event:${event.id}`,
    data: {kind: 'event', event} satisfies Drag,
  });
  return (
    <Popover
      open={open}
      onOpenChange={o => !o && useUi.getState().openEvent(null)}
    >
      <PopoverAnchor asChild>
        <div
          ref={setNodeRef}
          {...attributes}
          {...listeners}
          data-block
          onKeyDown={blockKeys({
            open: () => useUi.getState().openEvent(event.id),
            remove: () => deleteEvent(event),
          })}
          onClick={() =>
            !clicksSuppressed() && useUi.getState().openEvent(event.id)
          }
          className={`block-interactive cursor-pointer touch-manipulation truncate rounded px-1.5 py-px text-[11px] font-medium ${isDragging ? 'opacity-30' : ''}`}
          style={eventStyle(event.color)}
        >
          {event.title}
        </div>
      </PopoverAnchor>
      {open && (
        <PopoverContent sheet side="bottom" align="start">
          <EventEditor eventId={event.id} />
        </PopoverContent>
      )}
    </Popover>
  );
});

/**
 * Drags a session from outside the grid (inside a TimeGridDnd): dropped in
 * the hours it gets that day and time, on a day's all-day row that day and
 * no time. `place` tells this draggable from the same session's block.
 */
export function useSessionDrag(alloc: Allocation, place: string) {
  return useDraggable({
    id: `${place}:${alloc.id}`,
    data: {kind: 'alloc', alloc} satisfies Drag,
  });
}

/**
 * A task's deadline in the all-day row, dragged to plan time for it: into
 * the hours it makes a time block, onto a day's row a session with no time
 * yet. The deadline stays. Its length is what's left of the estimate, up to
 * the usual session length.
 */
function DraggableDue({
  item,
  lookups,
  today,
}: {
  item: Item;
  lookups: Lookups;
  today: ISODate;
}) {
  const committed = useStore(s =>
    committedHours(
      onDays(s.data.allocations).filter(a => a.itemId === item.id),
    ),
  );
  const left =
    item.estimateHours != null && item.estimateHours > committed
      ? item.estimateHours - committed
      : undefined;
  const {listeners, setNodeRef, isDragging} = useDraggable({
    id: `due:${item.id}`,
    data: {
      kind: 'due',
      item,
      hours: defaultAllocationHours(left),
    } satisfies Drag,
    disabled: isItemDone(item),
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      title="Drag into the day to plan time for it"
      className={`touch-none ${isDragging ? 'opacity-40' : ''}`}
    >
      <DueChip item={item} lookups={lookups} today={today} variant="strip" />
    </div>
  );
}

const StripChip = memo(function StripChip({
  alloc,
  lookups,
}: {
  alloc: Allocation;
  lookups: Lookups;
}) {
  const {attributes, listeners, setNodeRef, isDragging} = useDraggable({
    id: `alloc:${alloc.id}`,
    data: {kind: 'alloc', alloc} satisfies Drag,
  });
  const item = lookups.item(alloc.itemId);
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-block
      onKeyDown={blockKeys({
        open: () => useUi.getState().openItem(alloc.itemId),
        toggle: () => toggleSession(alloc.id),
        remove: () => removeSession(alloc.id),
      })}
      onClick={() =>
        !clicksSuppressed() && useUi.getState().openItem(alloc.itemId)
      }
      className={`block-interactive flex cursor-pointer touch-manipulation items-center gap-1 truncate rounded border-l-4 px-1.5 py-px text-[11px] font-medium ${isDragging ? 'opacity-30' : ''} ${
        alloc.done ? 'line-through opacity-60' : ''
      }`}
      style={{
        background: `color-mix(in srgb, ${lookups.color(item)} 55%, var(--color-panel))`,
        borderLeftColor: lookups.color(item),
      }}
      title="Planned without a time: drag onto the grid to time-block it"
    >
      <span className="min-w-0 flex-1 truncate text-strong">{item?.title}</span>
      <span className="tabular-nums opacity-70">
        {fmtDuration(alloc.plannedHours)}
      </span>
    </div>
  );
});

function DraftChip() {
  const look = useDraftLook();
  return (
    <Popover open onOpenChange={o => !o && useUi.getState().setDraft(null)}>
      <PopoverAnchor asChild>
        <div
          className={`animate-pop-in truncate rounded px-1.5 py-px text-[11px] font-medium shadow-md ${look.className}`}
          style={look.style}
        >
          {look.title}
        </div>
      </PopoverAnchor>
      <PopoverContent sheet side="bottom" align="start">
        <DraftEditor />
      </PopoverContent>
    </Popover>
  );
}

interface ColumnProps {
  date: ISODate;
  isToday: boolean;
  timed: Allocation[];
  events: EventPiece[];
  reserved: EventPiece[];
  /** The stretches logged as worked this day. */
  worked: WorkSpan[];
  /** Read-only Google events for this day. */
  google: GEvent[];
  hourHeight: number;
  lookups: Lookups;
}

// Days whose lists didn't change get equal props (sameProps), so they skip
// re-rendering.
const Column = memo(function Column({
  date,
  isToday,
  timed,
  events,
  reserved,
  worked,
  google,
  hourHeight,
  lookups,
}: ColumnProps) {
  const {setNodeRef, isOver} = useDroppable({id: `col|${date}`});
  const hasDraft = useUi(
    s =>
      !!s.draft &&
      !s.draft.allDay &&
      piecesOf(s.draft).some(p => p.date === date),
  );
  const layout = useMemo(
    () =>
      layoutSpans([
        ...google.map(e => ({
          id: e.key,
          start: e.startMin,
          end: shownEndMin(e),
        })),
        // With all of an event past midnight, so both its pieces get the
        // same side.
        ...events.map(({key, event, start, end, wraps, tail}) => ({
          id: key,
          start: tail ? end - eventLength(event) : start,
          end: wraps && !tail ? start + eventLength(event) : end,
        })),
        ...timed.map(a => ({
          id: a.id,
          start: toMinutes(a.start!),
          end: toMinutes(a.start!) + a.plannedHours * 60,
        })),
      ]),
    [events, timed, google],
  );

  return (
    <div
      ref={setNodeRef}
      data-col={date}
      onPointerDown={e => {
        if (e.button === 0 && e.target === e.currentTarget)
          selectTime(e, date, hourHeight);
      }}
      className={`drop-target relative border-l border-line ${isOver ? 'is-over bg-accent/5' : ''}`}
      style={{
        backgroundImage: `repeating-linear-gradient(to bottom, var(--color-line) 0 1px, transparent 1px ${hourHeight}px)`,
      }}
    >
      {reserved.map(r => (
        <ReservedBlock key={pieceKey(r)} piece={r} hourHeight={hourHeight} />
      ))}
      {worked.map(w => (
        <WorkedBlock key={w.id} span={w} hourHeight={hourHeight} />
      ))}
      {events.map(p => (
        <EventBlock
          key={pieceKey(p)}
          piece={p}
          pos={layout.get(p.key)}
          hourHeight={hourHeight}
        />
      ))}
      {google.map(e => (
        <GoogleTimedBlock
          key={e.key}
          ev={e}
          pos={layout.get(e.key)}
          hourHeight={hourHeight}
        />
      ))}
      {timed.map(a => (
        <AllocBlock
          key={a.id}
          alloc={a}
          pos={layout.get(a.id)}
          hourHeight={hourHeight}
          lookups={lookups}
        />
      ))}
      <SelectionGhost date={date} hourHeight={hourHeight} />
      <ResizeGhost date={date} hourHeight={hourHeight} />
      {hasDraft && <DraftBlock date={date} hourHeight={hourHeight} />}
      <DropPreview date={date} hourHeight={hourHeight} lookups={lookups} />
      {isToday && <NowLine hourHeight={hourHeight} />}
    </div>
  );
}, sameProps);

/**
 * A stretch logged as worked, tinted in the accent colour with a solid left
 * edge (in the gutter events leave): planned work is the hatched reserved
 * time, worked time is solid. See-through, like reserved time, so clicks
 * still create events; its label (bottom right, opposite the reserved
 * block's) opens its week on the Work page.
 */
function WorkedBlock({span, hourHeight}: {span: WorkSpan; hourHeight: number}) {
  const start = toMinutes(span.start);
  const end = endMinutes(span.end);
  const height = ((end - start) / 60) * hourHeight;
  const label = `Worked ${fmtWorkSpan(span)}`;
  return (
    <div
      className="pointer-events-none absolute right-0 left-0 border-l-2 border-accent bg-accent/10"
      style={{top: (start / 60) * hourHeight, height}}
    >
      {height >= 20 && (
        <a
          href={href({name: 'work', week: span.date})}
          aria-label={label}
          title={label}
          className="pointer-events-auto absolute right-1.5 bottom-1 z-[15] max-w-[calc(100%-0.75rem)] truncate rounded bg-panel/80 px-1 text-[10px] text-accent hover:bg-raised"
        >
          Worked
        </a>
      )}
    </div>
  );
}

/**
 * Reserved time (a reserved event, e.g. Work): hatched and see-through, so
 * clicks on it still create events. Its label is the handle: drag it to move
 * the block (to another day too), click it for its card; its top and bottom
 * edges resize it. On a repeating one, these change that day only. One past
 * midnight (sleep) is drawn in two pieces: either moves the whole of it, and
 * the edges at midnight move too (see model/pieces).
 */
const ReservedBlock = memo(function ReservedBlock({
  piece,
  hourHeight,
}: {
  piece: EventPiece;
  hourHeight: number;
}) {
  const {key, event} = piece;
  const open = useCardHere(piece);
  const dragged = useDragged(key);
  const [anchor, beside] = useBeside(open);
  const {attributes, listeners, setNodeRef} = useDraggable({
    id: `reserved:${key}:${piece.start}`,
    data: {kind: 'reserved', event, piece} satisfies Drag,
  });
  const {resizing, shown, left, top, bottom} = useEdges(
    piece,
    hourHeight,
    'Reserved time resized',
  );
  const label = event.title || 'Reserved';
  const openCard = () => useUi.getState().openPiece(piece);
  return (
    <div
      className={`reserved pointer-events-none absolute right-0 left-0 ${left ? 'opacity-0' : dragged ? 'opacity-40' : ''}`}
      style={{
        top: (shown.start / 60) * hourHeight,
        height: ((shown.end - shown.start) / 60) * hourHeight,
      }}
    >
      <div
        {...top}
        aria-hidden
        className="pointer-events-auto absolute inset-x-0 top-0 h-1.5 cursor-ns-resize touch-none"
      />
      <Popover
        open={open}
        onOpenChange={o => !o && useUi.getState().openEvent(null)}
      >
        <PopoverAnchor asChild ref={anchor}>
          <button
            ref={setNodeRef}
            {...attributes}
            {...listeners}
            data-block
            aria-label={`${label}, reserved ${timesLabel(event)}`}
            title="Reserved time: drag to move, drag its edges to resize (past midnight too), click to edit"
            onClick={() => !clicksSuppressed() && openCard()}
            onKeyDown={blockKeys({
              open: openCard,
              remove: () => deleteEvent(event),
            })}
            // Above events (which start at the left), so a meeting at the
            // start of the block doesn't cover it.
            className="block-interactive pointer-events-auto absolute top-1.5 right-1.5 z-[15] max-w-[calc(100%-0.75rem)] cursor-grab touch-none truncate rounded bg-panel/80 px-1 text-[10px] text-dim hover:bg-raised hover:text-fg"
          >
            {label}
            {resizing && ` · ${timesLabel(resizing)}`}
          </button>
        </PopoverAnchor>
        {open && (
          <PopoverContent {...beside}>
            <EventEditor eventId={key} />
          </PopoverContent>
        )}
      </Popover>
      <div
        {...bottom}
        aria-hidden
        className="pointer-events-auto absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize touch-none"
      />
    </div>
  );
}, sameProps);

/** Tells an event's two pieces apart. */
function pieceKey({key, tail}: EventPiece): string {
  return blockKey(key) + (tail ? '@tail' : '');
}

/** Whether the card of the event is open beside this piece: the one clicked, if both are shown. */
function useCardHere({key, both, tail}: EventPiece): boolean {
  return useUi(s => s.openEventId === key && (!both || s.openTail === tail));
}

/** Whether the event is being dragged, by either of its pieces. */
function useDragged(key: string): boolean {
  return useDropPreview(
    s => !!s.drag && 'event' in s.drag && s.drag.event.id === key,
  );
}

/** The event being resized by an edge, with the times it would get. */
const useResizing = create<{
  resizing: {event: CalendarEvent; times: EventTimes} | null;
}>(() => ({resizing: null}));

/**
 * Dragging the top or bottom edge of an event's piece, in 15-minute steps,
 * into the day before or after too: the times while dragging, what this piece
 * covers then, and whether the event has left this day.
 */
function useEdges(piece: EventPiece, hourHeight: number, message: string) {
  const {key, event, date} = piece;
  const resizing = useResizing(({resizing: r}) =>
    r?.event.id === key ? r.times : null,
  );
  const handle = (edge: 'start' | 'end') => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.stopPropagation(); // not a slot selection on the column
      let times: EventTimes | null = null;
      dragOverHours(e, hourHeight, {
        move(on, minute) {
          const at = snap(minute);
          // Back at midnight, the edge between two pieces is where it was.
          const back = on === date && at === piece[edge];
          times = back ? event : resizedTimes(piece, edge, on, at);
          useResizing.setState({resizing: {event, times}});
        },
        end(result) {
          useResizing.setState({resizing: null});
          if (result === 'moved' && times && times !== event) {
            const {date, start, end} = times;
            updateEvent(key, {date, start, end}, message);
          }
        },
      });
    },
    onClick: (e: ReactMouseEvent) => e.stopPropagation(),
  });
  // While it's resized off this day the block stays, unseen: it holds the pointer.
  const left = !!resizing && !pieceOn(resizing, date);
  const shown = pieceOn(resizing, date) ?? piece;
  return {resizing, shown, left, top: handle('start'), bottom: handle('end')};
}

/** The time being selected for a new event. */
const useSelected = create<{times: EventTimes | null}>(() => ({times: null}));

/**
 * Selects time from a press on an empty slot of `date`, for a new event.
 * A click makes one of the default length (on the half hour, or the quarter
 * for defaults under 30 min); any drag selects whole 15-minute slots.
 */
function selectTime(
  e: ReactPointerEvent<HTMLElement>,
  date: ISODate,
  hourHeight: number,
) {
  const {top} = e.currentTarget.getBoundingClientRect();
  const from = ((e.clientY - top) / hourHeight) * 60;
  dragOverHours(e, hourHeight, {
    move: (to, at) =>
      useSelected.setState({times: selectedTimes(date, from, to, at)}),
    end(result) {
      const {times} = useSelected.getState();
      useSelected.setState({times: null});
      const {setDraft} = useUi.getState();
      if (result === 'moved' && times) {
        const start = toMinutes(times.start);
        setDraft(draftAt(times.date, start, start + eventLength(times)));
      } else if (result === 'click') {
        const length = useStore.getState().data.settings.defaultEventMinutes;
        const step = length < 30 ? 15 : 30;
        const start = Math.min(Math.floor(from / step) * step, DAY_MIN - step);
        setDraft(draftAt(date, start, start + length));
      }
    },
  });
}

/** The piece on `date` of `times`, if any. */
function pieceOn(times: EventTimes | null, date: ISODate) {
  return times ? piecesOf(times).find(p => p.date === date) : undefined;
}

function SelectionGhost({
  date,
  hourHeight,
}: {
  date: ISODate;
  hourHeight: number;
}) {
  const times = useSelected(s => (pieceOn(s.times, date) ? s.times : null));
  const piece = pieceOn(times, date);
  if (!times || !piece) return null;
  return (
    <div
      className={`pointer-events-none absolute right-1 left-0.5 z-20 rounded-md px-1.5 py-0.5 text-[11px] font-medium shadow-lg ${cutClass(piece)}`}
      style={{
        top: (piece.start / 60) * hourHeight,
        height: ((piece.end - piece.start) / 60) * hourHeight,
        background: 'var(--color-event)',
        color: 'var(--color-on-block)',
      }}
    >
      {timesLabel(times)}
    </div>
  );
}

/** An event being resized into this day, which has no block of it to resize. */
function ResizeGhost({date, hourHeight}: {date: ISODate; hourHeight: number}) {
  const resizing = useResizing(({resizing: r}) =>
    r && pieceOn(r.times, date) && !pieceOn(r.event, date) ? r : null,
  );
  if (!resizing) return null;
  return (
    <EventGhost
      {...resizing}
      piece={pieceOn(resizing.times, date)!}
      hourHeight={hourHeight}
    />
  );
}

/** An event with other times, drawn over its day while it's dragged. */
function EventGhost({
  event,
  times,
  piece,
  hourHeight,
}: {
  event: CalendarEvent;
  times: Pick<EventTimes, 'start' | 'end'>;
  piece: DayPiece;
  hourHeight: number;
}) {
  const top = (piece.start / 60) * hourHeight;
  const height = Math.max(
    ((piece.end - piece.start) / 60) * hourHeight - 1,
    14,
  );
  if (isReserved(event))
    return (
      <div
        data-drop-preview
        className="reserved pointer-events-none absolute right-0 left-0 z-30 rounded-md px-1 pt-1.5 text-[10px] text-dim ring-2 ring-accent/60"
        style={{top, height}}
      >
        {event.title || 'Reserved'} · {timesLabel(times)}
      </div>
    );
  return (
    <div
      data-drop-preview
      className={`pointer-events-none absolute right-1 left-0.5 z-30 overflow-hidden rounded-md px-1.5 text-[11px] shadow-lg ring-2 ring-bg ${blockTextClass(height)} ${cutClass(piece)}`}
      style={{top, height, ...eventStyle(event.color)}}
    >
      <BlockLabel
        height={height}
        title={event.title}
        start={times.start}
        details={timesLabel(times)}
      />
    </div>
  );
}

/**
 * The event being created, anchored to its quick-create card: its piece on
 * `date`. The card is by the day it starts on.
 */
function DraftBlock({date, hourHeight}: {date: ISODate; hourHeight: number}) {
  const draft = useUi(s => s.draft)!;
  const look = useDraftLook();
  const piece = piecesOf(draft).find(p => p.date === date)!;
  const height = Math.max(((piece.end - piece.start) / 60) * hourHeight, 14);
  const [anchor, beside] = useBeside(!piece.tail);
  const block = (
    <div
      className={`absolute right-1 left-0.5 z-20 animate-pop-in overflow-hidden rounded-md px-1.5 text-[11px] shadow-lg transition-[top,height] ${blockTextClass(height)} ${look.className} ${cutClass(piece)}`}
      style={{
        top: (piece.start / 60) * hourHeight,
        height,
        ...look.style,
      }}
    >
      <BlockLabel
        height={height}
        title={look.title}
        start={draft.start}
        details={timesLabel(draft)}
      />
    </div>
  );
  if (piece.tail) return block;
  return (
    <Popover open onOpenChange={o => !o && useUi.getState().setDraft(null)}>
      <PopoverAnchor asChild ref={anchor}>
        {block}
      </PopoverAnchor>
      <PopoverContent {...beside}>
        <DraftEditor />
      </PopoverContent>
    </Popover>
  );
}

function NowLine({hourHeight}: {hourHeight: number}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const top = ((now.getHours() * 60 + now.getMinutes()) / 60) * hourHeight;
  return (
    <div
      className="pointer-events-none absolute right-0 left-0 z-30 border-t-2 border-danger"
      style={{top}}
    >
      <div className="-mt-[7px] -ml-[6px] h-3 w-3 rounded-full bg-danger" />
    </div>
  );
}

/** Drag the bottom edge of a block to change its length (15-minute steps). */
function useResize(
  startMin: number,
  hourHeight: number,
  commit: (endMin: number) => void,
) {
  const [previewEnd, setPreviewEnd] = useState<number | null>(null);
  const handleProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      e.stopPropagation(); // don't start a dnd-kit drag
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      const col = target.closest('[data-col]')!.getBoundingClientRect();
      // Up to midnight: a session then lasts whole quarter hours, and an
      // event's end is stored as 23:59.
      const toEnd = (y: number) =>
        Math.max(
          startMin + 15,
          Math.min(DAY_MIN, snap(((y - col.top) / hourHeight) * 60)),
        );
      const move = (ev: PointerEvent) => setPreviewEnd(toEnd(ev.clientY));
      // Cancelled (e.g. the browser took the touch over, or a key was
      // pressed): drop the preview, keep the length.
      const stop = () => {
        release();
        target.removeEventListener('pointermove', move);
        target.removeEventListener('pointerup', up);
        target.removeEventListener('pointercancel', stop);
        target.removeEventListener('lostpointercapture', stop);
        setPreviewEnd(null);
      };
      const up = (ev: PointerEvent) => {
        stop();
        suppressClicks();
        commit(toEnd(ev.clientY));
      };
      const release = holdDrag(stop);
      target.addEventListener('pointermove', move);
      target.addEventListener('pointerup', up);
      target.addEventListener('pointercancel', stop);
      target.addEventListener('lostpointercapture', stop);
    },
    onClick: (e: ReactMouseEvent) => e.stopPropagation(),
  };
  return {previewEnd, handleProps};
}

interface Pos {
  lane: number;
  lanes: number;
}

/** Resize grip height: 6px on normal blocks, a thin edge on short ones so the rest stays clickable. */
function handleHeight(blockPx: number) {
  return Math.max(3, Math.min(6, blockPx / 5));
}

function blockStyle(start: number, end: number, pos: Pos, hourHeight: number) {
  return {
    top: (start / 60) * hourHeight,
    height: Math.max(((end - start) / 60) * hourHeight - 1, 14),
    left: `calc(${(pos.lane / pos.lanes) * 100}% + 2px)`,
    width: `calc(${100 / pos.lanes}% - 6px)`,
  };
}

/** The square end of a piece at midnight, where its event goes on. */
function cutClass({wraps, tail}: DayPiece): string {
  if (!wraps) return '';
  return tail ? 'rounded-t-none' : 'rounded-b-none';
}

/** An event's block; one past midnight has one on each day, moving together. */
const EventBlock = memo(function EventBlock({
  piece,
  pos = {lane: 0, lanes: 1},
  hourHeight,
}: {
  piece: EventPiece;
  pos?: Pos;
  hourHeight: number;
}) {
  const {key, event} = piece;
  const open = useUi(s => s.openEventId === key);
  const cardHere = useCardHere(piece);
  const dragged = useDragged(key);
  const {attributes, listeners, setNodeRef} = useDraggable({
    id: `event:${key}:${piece.start}`,
    data: {kind: 'event', event, piece} satisfies Drag,
  });
  const {resizing, shown, left, bottom} = useEdges(
    piece,
    hourHeight,
    'Event resized',
  );
  const height = ((shown.end - shown.start) / 60) * hourHeight;
  const [anchor, beside] = useBeside(cardHere);
  const openCard = () => useUi.getState().openPiece(piece);

  return (
    <Popover
      open={open}
      onOpenChange={o => !o && useUi.getState().openEvent(null)}
    >
      <PopoverAnchor asChild ref={anchor}>
        <div
          ref={setNodeRef}
          {...attributes}
          {...listeners}
          data-block
          onKeyDown={blockKeys({
            open: openCard,
            remove: () => deleteEvent(event),
          })}
          onClick={() => !clicksSuppressed() && openCard()}
          className={`block-interactive absolute z-10 cursor-pointer touch-manipulation overflow-hidden rounded-md px-1.5 text-[11px] ${blockTextClass(height)} ${cutClass(shown)} ${
            left ? 'opacity-0' : dragged ? 'opacity-30' : ''
          } ${open ? 'shadow-lg ring-2 ring-bg' : ''} ${resizing ? 'resizing' : ''}`}
          style={{
            ...blockStyle(shown.start, shown.end, pos, hourHeight),
            ...eventStyle(event.color),
          }}
        >
          <BlockLabel
            height={height}
            title={eventTitle(event)}
            start={event.start}
            details={timesLabel(resizing ?? event)}
          />
          <div
            {...bottom}
            className="absolute right-0 bottom-0 left-0 cursor-ns-resize touch-none"
            style={{height: handleHeight(height)}}
          />
        </div>
      </PopoverAnchor>
      {cardHere && (
        <PopoverContent {...beside}>
          <EventEditor eventId={key} />
        </PopoverContent>
      )}
    </Popover>
  );
});

const AllocBlock = memo(function AllocBlock(props: {
  alloc: Allocation;
  pos?: Pos;
  hourHeight: number;
  lookups: Lookups;
}) {
  const {alloc, pos = {lane: 0, lanes: 1}, hourHeight, lookups} = props;
  const {attributes, listeners, setNodeRef, isDragging} = useDraggable({
    id: `alloc:${alloc.id}`,
    data: {kind: 'alloc', alloc} satisfies Drag,
  });
  const item = lookups.item(alloc.itemId);
  const start = toMinutes(alloc.start!);
  const {previewEnd, handleProps} = useResize(start, hourHeight, end =>
    updateSession(
      alloc.id,
      {plannedHours: (end - start) / 60},
      'Session resized',
    ),
  );
  const end = previewEnd ?? start + alloc.plannedHours * 60;
  const height = ((end - start) / 60) * hourHeight;
  const done = alloc.done || (item ? isItemDone(item) : false);

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-block
      onKeyDown={blockKeys({
        open: () => useUi.getState().openItem(alloc.itemId),
        toggle: () => toggleSession(alloc.id),
        remove: () => removeSession(alloc.id),
      })}
      onClick={() =>
        !clicksSuppressed() && useUi.getState().openItem(alloc.itemId)
      }
      className={`block-interactive absolute z-10 cursor-pointer touch-manipulation overflow-hidden rounded-md border-l-4 px-1.5 text-[11px] ${blockTextClass(height)} ${
        isDragging ? 'opacity-30' : done ? 'opacity-60' : ''
      } ${previewEnd != null ? 'resizing' : ''}`}
      style={{
        ...blockStyle(start, end, pos, hourHeight),
        background: `color-mix(in srgb, ${lookups.color(item)} 55%, var(--color-panel))`,
        borderLeftColor: lookups.color(item),
      }}
      title={`${item?.title ?? ''}\n${alloc.start} · ${fmtDuration((end - start) / 60)}`}
    >
      <BlockLabel
        height={height}
        title={
          <span className={`strike ${done ? 'is-struck' : ''}`}>
            {item?.title}
          </span>
        }
        titleClassName="text-strong"
        start={alloc.start!}
        details={`${alloc.start} – ${endLabel(end)} · ${
          item ? (lookups.project(item.projectId)?.name ?? '') : ''
        }`}
      />
      <div
        {...handleProps}
        className="absolute right-0 bottom-0 left-0 cursor-ns-resize touch-none"
        style={{height: handleHeight(height)}}
      />
    </div>
  );
});

/**
 * While a block is dragged over this column: where it would land, with its new
 * time, like Google Calendar. Only this component re-renders on pointer moves.
 */
function DropPreview({
  date,
  hourHeight,
  lookups,
}: {
  date: ISODate;
  hourHeight: number;
  lookups: Lookups;
}) {
  const here = (p: DayPiece) => p.date === date;
  const landing = useDropPreview(s =>
    s.landing?.pieces.some(here) ? s.landing : null,
  );
  const drag = useDropPreview(s => s.drag);
  const piece = landing?.pieces.find(here);
  if (!landing || !piece || !drag) return null;
  if ('event' in drag)
    return (
      <EventGhost
        event={drag.event}
        times={landing}
        piece={piece}
        hourHeight={hourHeight}
      />
    );
  const {start, end} = piece;
  const height = Math.max(((end - start) / 60) * hourHeight - 1, 14);
  const item =
    drag.kind === 'alloc'
      ? lookups.item(drag.alloc.itemId)
      : drag.kind === 'item' || drag.kind === 'due'
        ? drag.item
        : null;
  const color = lookups.color(item ?? undefined);
  return (
    <div
      data-drop-preview
      className={`pointer-events-none absolute right-1 left-0.5 z-30 overflow-hidden rounded-md border-l-4 px-1.5 text-[11px] text-strong shadow-lg ring-2 ring-bg ${blockTextClass(height)}`}
      style={{
        top: (start / 60) * hourHeight,
        height,
        background: `color-mix(in srgb, ${color} 55%, var(--color-panel))`,
        borderLeftColor: color,
      }}
    >
      <BlockLabel
        height={height}
        title={item?.title ?? ''}
        start={landing.start}
        details={timesLabel(landing)}
      />
    </div>
  );
}

/** The floating copy under the pointer, shown when not over a day column (there the preview shows it). */
function DragGhost({drag}: {drag: Drag}) {
  const overColumn = useDropPreview(s => s.landing !== null);
  const lookups = useLookups();
  if (overColumn) return null;
  if (drag.kind === 'reserved')
    return (
      <div className="reserved w-40 animate-lift cursor-grabbing truncate rounded-md border border-line px-1.5 py-0.5 text-[11px] text-dim shadow-xl">
        {drag.event.title || 'Reserved'}
      </div>
    );
  const item =
    drag.kind === 'item' || drag.kind === 'due'
      ? drag.item
      : drag.kind === 'alloc'
        ? lookups.item(drag.alloc.itemId)
        : undefined;
  const title = drag.kind === 'event' ? drag.event.title : (item?.title ?? '');
  return (
    <div
      className="w-40 animate-lift cursor-grabbing truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium shadow-xl"
      style={
        drag.kind === 'event'
          ? eventStyle(drag.event.color)
          : {
              background: lookups.color(item),
              color: 'var(--color-on-block)',
            }
      }
    >
      {title}
    </div>
  );
}
