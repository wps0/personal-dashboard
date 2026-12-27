import {create} from '@bufbuild/protobuf';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import {
  LONG_PRESS_BUZZ_MS,
  LONG_PRESS_MS,
  LONG_PRESS_SLOP_PX,
  PLAN_DAYS,
  NOW_CHECK_MS,
} from './config';
import * as pb from './gen/dashboard/data_pb';
import {capacityFor, plannedOnDay, type CapacityInfo} from './model/capacity';
import {addDays, todayISO, type DayOfWeek} from './model/dates';
import {onDays} from './model/picks';
import {piecesByDay} from './model/pieces';
import {isReserved} from './model/reserved';
import {
  weekStartOf,
  type Allocation,
  type Area,
  type CalendarEvent,
  type ISODate,
  type Item,
  type Project,
} from './model/types';
import {useStore} from './store';
import {useGoogleEvents} from './google/use_google_events';
import {fromMinutes} from './model/time';

export interface Lookups {
  item(id: string): Item | undefined;
  project(id: string): Project | undefined;
  area(id: string): Area | undefined;
  /** Area color for an item (or a project's new item), via its project. */
  color(item: Pick<Item, 'projectId'> | undefined): string;
}

const FALLBACK_COLOR = '#94a3b8';

/**
 * A ref that always holds the latest committed `value`, for callbacks that
 * outlive a render (timers, global handlers). It is updated after commit, not
 * during render.
 */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** The first day of the week (Settings → Calendar), as `Date.getDay()` numbers it. */
export function useWeekStart(): DayOfWeek {
  return useStore(s => weekStartOf(s.data.settings.weekStart));
}

/** Id lookups that only change when items, projects or areas change (not on notes or plans). */
export function useLookups(): Lookups {
  const items = useStore(s => s.data.items);
  const projects = useStore(s => s.data.projects);
  const areas = useStore(s => s.data.areas);
  return useMemo(() => {
    const im = new Map(items.map(i => [i.id, i]));
    const pm = new Map(projects.map(p => [p.id, p]));
    const am = new Map(areas.map(a => [a.id, a]));
    return {
      item: id => im.get(id),
      project: id => pm.get(id),
      area: id => am.get(id),
      color: item => {
        const p = item && pm.get(item.projectId);
        return (p && am.get(p.areaId)?.color) ?? FALLBACK_COLOR;
      },
    };
  }, [items, projects, areas]);
}

/**
 * Capacity per day; only recomputed when events or capacity settings change.
 * Busy Google Calendar events and reserved time count too.
 */
export function useCapacities(days: ISODate[]): Map<ISODate, CapacityInfo> {
  const events = useStore(s => s.data.events);
  const settings = useStore(s => s.data.settings);
  const google = useGoogleEvents(days);
  return useMemo(() => {
    const want = new Set(days);
    // Each day's pieces, so sleep from 23:00 takes the next morning too.
    const byDay = new Map<ISODate, CalendarEvent[]>();
    const reserved = new Map<ISODate, CalendarEvent[]>();
    for (const [d, pieces] of piecesByDay(events, days))
      for (const p of pieces) {
        const part = create(pb.CalendarEventSchema, {
          id: p.key,
          date: d,
          start: fromMinutes(p.start),
          end: fromMinutes(p.end),
        });
        const m = isReserved(p.event) ? reserved : byDay;
        m.set(d, [...(m.get(d) ?? []), part]);
      }
    for (const [d, list] of google) {
      if (!want.has(d)) continue;
      const busy = list
        .filter(g => g.busy)
        .map(g =>
          create(pb.CalendarEventSchema, {
            id: g.key,
            title: g.title,
            date: d,
            start: fromMinutes(g.startMin),
            end: fromMinutes(Math.min(g.endMin, 1439)),
          }),
        );
      byDay.set(d, [...(byDay.get(d) ?? []), ...busy]);
    }
    return new Map(
      days.map(d => [
        d,
        capacityFor(
          d,
          settings.capacityRules,
          settings.dayCapacity,
          byDay.get(d) ?? [],
          reserved.get(d),
        ),
      ]),
    );
  }, [days, events, settings, google]);
}

/** The days to offer for planning: from today on, or `from` if it's later. */
export function usePlanDays(from?: ISODate): ISODate[] {
  const today = useToday();
  const first = from && from > today ? from : today;
  return useMemo(
    () => Array.from({length: PLAN_DAYS}, (_, i) => addDays(first, i)),
    [first],
  );
}

/** The sessions that have a day: without the ones only picked for a week. */
export function useDaySessions(): Allocation[] {
  return useStore(s => onDays(s.data.allocations));
}

/**
 * The hours still free to plan on each of `days`: the day's capacity less
 * what's planned on it.
 */
export function useFreeHours(days: ISODate[]): Map<ISODate, number> {
  const allocations = useDaySessions();
  const capacities = useCapacities(days);
  return useMemo(
    () =>
      new Map(
        days.map(d => {
          const c = capacities.get(d)!;
          const planned = plannedOnDay(
            allocations.filter(a => a.date === d),
            c,
          );
          return [d, Math.max(0, c.total - planned)];
        }),
      ),
    [days, allocations, capacities],
  );
}

/** Animation class for a change of the first visible day (or period): content slides in from the side we moved toward. */
export function useSlide(first: string): string {
  // Remembers the previous value in state (React's pattern for reacting to a
  // changed prop during render) rather than in a ref.
  const [seen, setSeen] = useState({first, dir: ''});
  if (seen.first !== first) {
    const dir = first > seen.first ? 'animate-from-right' : 'animate-from-left';
    setSeen({first, dir});
    return dir;
  }
  return seen.dir;
}

/** Whether a CSS media query matches, updating when it changes (e.g. on rotation). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    onChange => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Whether a page's sidebar is shown on wide screens, and its switch; per device, like the theme. */
export function useSidebarShown(
  page: 'calendar' | 'plan',
): [boolean, () => void] {
  const key = `personal-dashboard/${page}-sidebar`;
  const [shown, setShown] = useState(() => {
    try {
      return localStorage.getItem(key) !== 'hidden';
    } catch {
      return true;
    }
  });
  const toggle = () => {
    setShown(!shown);
    try {
      if (shown) localStorage.setItem(key, 'hidden');
      else localStorage.removeItem(key);
    } catch {
      // Storage blocked: the choice just won't outlive the tab.
    }
  };
  return [shown, toggle];
}

/** Re-checks the date at the next local midnight and whenever the app comes back to the foreground. */
function subscribeToday(onChange: () => void) {
  let timer = 0;
  const check = () => {
    onChange();
    window.clearTimeout(timer);
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    );
    timer = window.setTimeout(check, midnight.getTime() - now.getTime());
  };
  check();
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('focus', check);
    document.removeEventListener('visibilitychange', check);
  };
}

/** Today's date, changing at midnight so an app left open overnight moves on to the new day. */
export function useToday(): ISODate {
  return useSyncExternalStore(subscribeToday, todayISO);
}

function subscribeMinute(onChange: () => void) {
  const timer = window.setInterval(onChange, NOW_CHECK_MS);
  document.addEventListener('visibilitychange', onChange);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', onChange);
  };
}

/** The current minute; re-renders as it changes. */
export function useNow(): Date {
  const minute = useSyncExternalStore(subscribeMinute, () =>
    Math.floor(Date.now() / 60_000),
  );
  return useMemo(() => new Date(minute * 60_000), [minute]);
}

/**
 * Handlers that call `onLongPress` when a finger (or the mouse) rests on the
 * element for LONG_PRESS_MS without moving. Moving or scrolling first
 * cancels it; the click that ends a long press is swallowed.
 */
export function useLongPress(onLongPress: () => void) {
  const timer = useRef<number>(undefined);
  const start = useRef<{x: number; y: number} | null>(null);
  const fired = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const cancel = () => {
    window.clearTimeout(timer.current);
    start.current = null;
  };
  return {
    onPointerDown(e: PointerEvent) {
      if (e.button !== 0) return;
      fired.current = false;
      start.current = {x: e.clientX, y: e.clientY};
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        fired.current = true;
        start.current = null;
        navigator.vibrate?.(LONG_PRESS_BUZZ_MS);
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove(e: PointerEvent) {
      const s = start.current;
      if (
        s &&
        Math.hypot(e.clientX - s.x, e.clientY - s.y) > LONG_PRESS_SLOP_PX
      )
        cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    // The browser's own long-press menu.
    onContextMenu(e: MouseEvent) {
      e.preventDefault();
    },
    onClickCapture(e: MouseEvent) {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
