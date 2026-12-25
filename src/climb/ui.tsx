/**
 * @fileoverview The climbing log's building blocks, in its look ("Soft",
 * docs/climbing.md): filled blocks with no outlines and round corners, pill
 * choices with the chosen one in orange.
 */

import {
  ChartNoAxesColumn,
  ChevronLeft,
  CircleGauge,
  History,
  House,
  Mountain,
  Settings,
} from 'lucide-react';
import {Undo2, X} from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {CLIMB_TAB_SLIDE_MS, CLIMB_UNDO_BAR_MS} from '../config';
import {holdBack, href, type Route} from './router';
import {dismissBar, setNotice, undo, useClimb} from './store';

type Tab = 'today' | 'progress' | 'history';

const TABS: {tab: Tab; label: string; icon: typeof House}[] = [
  {tab: 'today', label: 'Today', icon: House},
  {tab: 'progress', label: 'Progress', icon: ChartNoAxesColumn},
  {tab: 'history', label: 'History', icon: History},
];

/** A filled block: a list, a chart, a group of settings. */
export const BLOCK = 'rounded-3xl bg-raised';

/** A list in a block, its rows split by faint lines. */
export const LIST = `${BLOCK} divide-y divide-line/70`;

/** A value or control inside a block's row. */
export const IN_BLOCK = 'rounded-lg bg-bg';

const SMALL =
  'flex h-10 items-center gap-1.5 rounded-full bg-raised px-4 text-[14px]';

/** A small button that isn't the main action: "+ gym", "Export". */
export const SMALL_BUTTON = `${SMALL} text-fg`;

/** The same for deleting, in red. */
export const SMALL_DELETE_BUTTON = `${SMALL} text-danger`;

/** A screen's width: one column up to a small laptop, two beyond (lg). */
export const WIDTH = 'mx-auto w-full max-w-3xl lg:max-w-6xl';

const WIDE = '(min-width: 1024px)';

/** Whether there's room for two columns: Tailwind's lg. */
export function useWide(): boolean {
  return useSyncExternalStore(
    onChange => {
      const m = window.matchMedia(WIDE);
      m.addEventListener('change', onChange);
      return () => m.removeEventListener('change', onChange);
    },
    () => window.matchMedia(WIDE).matches,
  );
}

/** The link back to the dashboard, at the top of every screen. */
export function DashboardLink() {
  return (
    <a
      href="../"
      className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-raised px-3 text-[14px] text-fg"
    >
      <CircleGauge size={16} className="text-dim" aria-hidden />
      Dashboard
    </a>
  );
}

/** The links at the right end of the top bar. */
function BarLinks() {
  return (
    <>
      <DashboardLink />
      <a
        href={href({name: 'settings'})}
        aria-label="Settings"
        className="icon-btn h-11 w-11"
      >
        <Settings size={20} />
      </a>
    </>
  );
}

/** A screen's title, at the top on a phone. */
export function Header({
  title,
  back,
  right,
}: {
  title: ReactNode;
  /** Where the back arrow goes; without it, the log's mark. */
  back?: Route;
  right?: ReactNode;
}) {
  return (
    <header
      className={`flex h-14 shrink-0 items-center gap-2 bg-bg px-2 ${WIDTH}`}
    >
      {back ? (
        <a href={href(back)} aria-label="Back" className="icon-btn h-11 w-11">
          <ChevronLeft size={22} />
        </a>
      ) : (
        <Mountain size={22} className="mx-2 shrink-0 text-accent" aria-hidden />
      )}
      <h1 className="min-w-0 flex-1 truncate text-[17px] font-semibold text-strong">
        {title}
      </h1>
      {right ?? <BarLinks />}
    </header>
  );
}

/**
 * The bar on a computer: the same on every screen, so that nothing in it
 * moves. Phones have the tabs at the bottom.
 */
export function TopBar({active}: {active: Tab | null}) {
  return (
    <div
      className={`hidden h-14 shrink-0 items-center gap-2 bg-bg px-2 md:flex ${WIDTH}`}
    >
      <Mountain size={22} className="mx-2 shrink-0 text-accent" aria-hidden />
      <span className="text-[17px] font-semibold text-strong">Climb</span>
      <nav className="ml-4 flex flex-1 items-center gap-1">
        {TABS.map(({tab, label, icon: Icon}) => {
          const on = tab === active;
          return (
            <a
              key={tab}
              href={href({name: tab})}
              aria-current={on ? 'page' : undefined}
              className={`relative flex h-9 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium ${on ? 'text-accent' : 'text-dim hover:text-fg'}`}
            >
              {on && <TabPill bar="top" tint="bg-accent/15" />}
              <Icon size={16} className="relative" aria-hidden />
              <span className="relative">{label}</span>
            </a>
          );
        })}
      </nav>
      <BarLinks />
    </div>
  );
}

/** Where each bar's pill last was: a new screen draws its bars anew. */
const pillAt = new Map<string, number>();

/** The current tab's background; it slides over from the last tab's. */
function TabPill({bar, tint}: {bar: string; tint: string}) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current!;
    const {left, width} = pill.getBoundingClientRect();
    // Not shown at this window size.
    if (!width) return;
    const from = pillAt.get(bar);
    pillAt.set(bar, left);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (from === undefined || still) return;
    pill.animate(
      [{transform: `translateX(${from - left}px)`}, {transform: 'none'}],
      {duration: CLIMB_TAB_SLIDE_MS, easing: 'ease-out'},
    );
  }, [bar]);
  return (
    <span
      ref={ref}
      aria-hidden
      className={`absolute inset-0 rounded-full ${tint}`}
    />
  );
}

/** The tabs at the bottom, on a phone. */
function Tabs({active}: {active: Tab}) {
  return (
    <nav className="grid shrink-0 grid-cols-3 bg-bg pb-[env(safe-area-inset-bottom)] md:hidden">
      {TABS.map(({tab, label, icon: Icon}) => {
        const on = tab === active;
        return (
          <a
            key={tab}
            href={href({name: tab})}
            aria-current={on ? 'page' : undefined}
            className={`flex h-16 flex-col items-center justify-center gap-1 text-[12px] ${on ? 'font-medium text-strong' : 'text-dim'}`}
          >
            <span
              className={`relative flex h-8 w-16 items-center justify-center ${on ? 'text-accent' : ''}`}
            >
              {on && <TabPill bar="bottom" tint="bg-accent/20" />}
              <Icon size={22} className="relative" aria-hidden />
            </span>
            {label}
          </a>
        );
      })}
    </nav>
  );
}

/**
 * The last change, with Undo, floating above the bottom edge for a few
 * seconds; and a problem (saving failed) until it's dismissed.
 */
export function UndoBar() {
  const bar = useClimb(s => s.bar);
  const notice = useClimb(s => s.notice);
  useEffect(() => {
    if (!bar) return;
    const t = window.setTimeout(dismissBar, CLIMB_UNDO_BAR_MS);
    return () => window.clearTimeout(t);
  }, [bar]);
  if (notice)
    return (
      <div
        role="alert"
        className="mx-3 mb-3 flex shrink-0 items-start gap-3 rounded-2xl bg-raised px-4 py-3 text-[14px] text-danger md:mx-auto md:w-full md:max-w-lg"
      >
        <span className="flex-1">{notice}</span>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => setNotice(null)}
          className="icon-btn h-8 w-8"
        >
          <X size={16} />
        </button>
      </div>
    );
  if (!bar) return null;
  return (
    <div
      role="status"
      className="mx-3 mb-3 flex h-12 shrink-0 items-center gap-3 rounded-2xl bg-raised px-4 text-[14px] md:mx-auto md:w-full md:max-w-lg"
    >
      <span className="min-w-0 flex-1 truncate text-strong">{bar.message}</span>
      <button
        type="button"
        onClick={undo}
        className="flex h-9 items-center gap-1.5 rounded-full px-3 font-medium text-accent"
      >
        <Undo2 size={16} aria-hidden /> Undo
      </button>
    </div>
  );
}

/** A screen with the tabs: Today, Progress, History. */
export function TabScreen({
  tab,
  title,
  detail,
  children,
}: {
  tab: Tab;
  title: string;
  /** On a computer, a pane beside the screen, scrolling on its own. */
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="relative flex h-full flex-col bg-bg text-[15px]">
      <TopBar active={tab} />
      <h1 className="sr-only max-md:hidden">{title}</h1>
      <div className="md:hidden">
        <Header title={title} />
      </div>
      {detail ? (
        <main className={`flex min-h-0 flex-1 ${WIDTH}`}>
          <div className="w-[26rem] shrink-0 overflow-y-auto pb-6">
            {children}
          </div>
          <div className="min-w-0 flex-1 overflow-y-auto pb-6">{detail}</div>
        </main>
      ) : (
        <main className="min-h-0 flex-1 overflow-y-auto pb-6">
          <div className={WIDTH}>{children}</div>
        </main>
      )}
      <UndoBar />
      <Tabs active={tab} />
    </div>
  );
}

/** A screen of its own, with a back arrow and no tabs. */
export function SubScreen({
  title,
  back,
  wide = false,
  children,
}: {
  title: ReactNode;
  back: Route;
  /** Lays its sections out in two columns on a computer. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="relative flex h-full flex-col bg-bg text-[15px]">
      <TopBar active={null} />
      <Header title={title} back={back} right={<span />} />
      <main className="min-h-0 flex-1 overflow-y-auto pb-6">
        <div
          className={
            wide
              ? `${WIDTH} lg:columns-2 lg:gap-0 lg:[&>section]:break-inside-avoid`
              : 'mx-auto w-full max-w-3xl'
          }
        >
          {children}
        </div>
      </main>
      <UndoBar />
    </div>
  );
}

export function Section({
  title,
  more,
  children,
}: {
  title: ReactNode;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="px-4 pt-6">
      <div className="mb-2 flex items-baseline">
        <h2 className="flex-1 text-[15px] font-semibold text-strong">
          {title}
        </h2>
        {more}
      </div>
      {children}
    </section>
  );
}

/**
 * A form over the screen: from the bottom on a phone, a dialog in the
 * middle on a computer. Esc, a click beside it and going back close it.
 */
export function Sheet({
  label,
  onClose,
  onBack = onClose,
  children,
}: {
  label: string;
  onClose(): void;
  /** Going back, if that does more than close it. */
  onBack?(): void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Into the sheet for the keyboard, and back where it was after.
    const before = document.activeElement;
    panel.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const back = useEffectEvent(onBack);
  useEffect(() => holdBack(() => back()), []);
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50 md:fixed md:items-center md:justify-center md:p-6"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal
        aria-label={label}
        tabIndex={-1}
        className="max-h-full overflow-y-auto rounded-t-[28px] bg-panel px-4 pt-3 pb-5 shadow-2xl outline-none md:w-full md:max-w-md md:rounded-[28px] md:p-6"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line md:hidden" />
        {children}
      </div>
    </div>
  );
}

/** What a screen shows before there's anything on it. */
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof House;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={`mx-4 mt-4 p-6 text-center ${BLOCK}`}>
      <Icon size={28} className="mx-auto text-accent" aria-hidden />
      <h2 className="mt-3 text-[17px] font-semibold text-strong">{title}</h2>
      <div className="mt-1 text-[14px] text-dim">{children}</div>
    </div>
  );
}

/** A gym's colour label, as a swatch (black and white get a ring). */
export function Swatch({hex, size = 'h-7 w-7'}: {hex: string; size?: string}) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 rounded-md ring-1 ring-white/25 ${size}`}
      style={{background: hex}}
    />
  );
}

/** A choice of a few options, as pills; the chosen one is filled. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly {value: T; label: ReactNode}[];
  value: T;
  onChange(value: T): void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex min-w-0 flex-1 rounded-full bg-raised p-1"
    >
      {options.map(o => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`h-10 min-w-0 flex-1 rounded-full text-[14px] ${on ? 'bg-accent font-semibold text-on-accent' : 'text-fg'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
