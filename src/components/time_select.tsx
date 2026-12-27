import {ChevronDown} from 'lucide-react';
import {
  memo,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  endLabel,
  endMinutes,
  fromMinutes,
  MIDNIGHT_END,
  parseTime,
  showEnd,
  toMinutes,
} from '../model/time';
import {eventLength} from '../model/pieces';
import {Popover, PopoverAnchor, PopoverContent} from './ui/popover';

interface Props {
  /** `HH:MM`; anything else (e.g. "--:--") shows as an empty field with it as the hint. */
  value: string;
  onChange(v: string): void;
  /**
   * For an end time: only offer times after this, labelled with the duration
   * ("11:00 (1 h)"), up to 00:00, the end of the day (stored as 23:59).
   */
  after?: string;
  /** With `after`: an end may be the next day, under a day later. */
  overnight?: boolean;
  variant?: 'field' | 'ghost';
  className?: string;
  ariaLabel?: string;
}

function duration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const TIME = /^\d\d:\d\d$/;

const DAY_MIN = 24 * 60;
const STEP_MIN = 15;

/** An entry of the list; `at` puts it in order, also past midnight. */
interface Option {
  at: number;
  value: string;
  label: string;
}

function timeOptions(): Option[] {
  return Array.from({length: DAY_MIN / STEP_MIN}, (_, i) => {
    const value = fromMinutes(i * STEP_MIN);
    return {at: i * STEP_MIN, value, label: value};
  });
}

/** Ends for a start: 00:00 is always one, whatever the start's minutes. */
export function endOptions(start: string, overnight: boolean): Option[] {
  const from = toMinutes(start);
  const last = overnight && from ? from + DAY_MIN - STEP_MIN : DAY_MIN;
  const ends = new Set([DAY_MIN]);
  for (let m = from + STEP_MIN; m <= last; m += STEP_MIN) ends.add(m);
  return [...ends]
    .sort((a, b) => a - b)
    .map(m => ({
      at: m - from,
      value: m === DAY_MIN ? MIDNIGHT_END : fromMinutes(m % DAY_MIN),
      label: `${endLabel(m)} (${duration(m - from)})`,
    }));
}

/**
 * A typed time; as an end, "0", "00:00", "24" and "24:00" are the end of the
 * day (stored as 23:59).
 */
function typedTime(text: string, end: boolean): string | null {
  if (end && /^24(:?00)?$/.test(text.replace(/\s+/g, ''))) return MIDNIGHT_END;
  const t = parseTime(text);
  return end && t === '00:00' ? MIDNIGHT_END : t;
}

/**
 * A time of day, like Google Calendar's: type any time ("9:07", "907",
 * "9.07") or pick one from a list in 15-minute steps, which opens as the field
 * is focused, scrolled to the current time. Enter or leaving the field keeps
 * what was typed; Esc goes back.
 */
function TimeSelectImpl({
  value,
  onChange,
  after,
  overnight = false,
  variant,
  className = 'w-24',
  ariaLabel,
}: Props) {
  const isTime = TIME.test(value);
  const end = after !== undefined;
  // An end at the end of the day shows as 00:00.
  const show = (v: string) => (end ? showEnd(v) : v);
  const options = useMemo(
    () => (after ? endOptions(after, overnight) : timeOptions()),
    [after, overnight],
  );
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(isTime ? show(value) : '');
  // Show outside changes to the value (set during render, not in an effect).
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setText(TIME.test(value) ? show(value) : '');
  }
  // The option picked with the arrow keys; -1 while what's typed is what
  // counts. The mouse only highlights (`hover`), so Enter keeps what's typed.
  const [active, setActive] = useState(-1);
  const [hover, setHover] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  // The field was tapped with a finger (rather than clicked or tabbed to).
  const touched = useRef(false);
  const listId = useId();

  // The option at or just before a time, to show where it is in the list.
  const near = (t: string) => {
    const at = !after
      ? toMinutes(t)
      : overnight
        ? eventLength({start: after, end: t})
        : endMinutes(t) - toMinutes(after);
    let i = options.findIndex(o => o.at > at);
    if (i === -1) i = options.length;
    return Math.max(0, i - 1);
  };
  const fits = (t: string) =>
    !after ||
    (overnight
      ? endMinutes(t) !== toMinutes(after)
      : endMinutes(t) > toMinutes(after));
  const close = () => {
    setOpen(false);
    setActive(-1);
    setHover(-1);
  };
  /** Keeps a typed time if it's one; otherwise back to the value. */
  const commit = (typed: string) => {
    const t = typedTime(typed, end);
    if (t && fits(t) && t !== value) onChange(t);
    setText(isTime ? show(value) : '');
    close();
  };
  const pick = (t: string) => {
    if (t !== value) onChange(t);
    // Until the new value comes back: it may be another one (work past
    // midnight ends at midnight, and goes on the next day).
    setText(isTime ? show(value) : '');
    close();
    // Done with the field, as Enter in any field here: Ctrl+Z undoes the
    // change again rather than the typing.
    input.current?.blur();
  };

  const typedNear = typedTime(text, end);
  const nearIndex = near(typedNear ?? (isTime ? value : '09:00'));
  // While a time is typed, the list moves to it.
  const follow = typedNear && text !== show(value) ? near(typedNear) : -1;

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const from = active >= 0 ? active : nearIndex;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(
        Math.max(0, Math.min(options.length - 1, from + (open ? step : 0))),
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (active >= 0) pick(options[active].value);
      else e.currentTarget.blur();
    }
  };

  return (
    <Popover open={open} onOpenChange={o => !o && close()}>
      <PopoverAnchor asChild>
        <span
          className={`inline-flex h-7 min-w-0 items-center gap-1 rounded-md px-2 transition-colors duration-150 ${
            variant === 'ghost'
              ? 'hover:bg-raised focus-within:bg-raised'
              : 'border border-line bg-raised hover:border-dim/50'
          } ${className}`}
          onPointerDown={e => {
            touched.current = e.pointerType === 'touch';
          }}
          onClick={() => {
            input.current?.focus();
            setOpen(true);
          }}
        >
          <input
            ref={input}
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              open && active >= 0 ? `${listId}-${active}` : undefined
            }
            inputMode="numeric"
            size={1}
            value={text}
            // Tapped: the time shows here, and typing starts afresh.
            placeholder={isTime ? show(value) : value}
            onChange={e => {
              setText(e.target.value);
              setActive(-1);
              setOpen(true);
            }}
            onFocus={e => {
              // A finger: no selection (a phone puts handles over the field),
              // just an empty field with the time as its hint; leaving it
              // untouched keeps the time.
              if (touched.current) setText('');
              else e.currentTarget.select();
              touched.current = false;
              setOpen(true);
            }}
            onBlur={() => commit(text)}
            onKeyDown={onKeyDown}
            onPointerDown={e => {
              e.stopPropagation();
              touched.current = e.pointerType === 'touch';
            }}
            className="min-w-[5ch] flex-1 bg-transparent tabular-nums outline-none placeholder:text-dim"
          />
          <ChevronDown
            size={14}
            aria-hidden
            // Phones: the list opens on a tap; the room goes to the time.
            className={`shrink-0 text-dim transition-transform duration-200 max-sm:hidden ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </PopoverAnchor>
      {open && (
        <PopoverContent
          align="start"
          sideOffset={4}
          onOpenAutoFocus={e => e.preventDefault()}
          onCloseAutoFocus={e => e.preventDefault()}
          // Esc closes the list (only: the card it's in stays) and goes back
          // to the value. Radix handles it before the field's own keydown.
          onEscapeKeyDown={() => setText(isTime ? show(value) : '')}
          onInteractOutside={e => {
            // A press on the field itself isn't outside.
            if (input.current?.parentElement?.contains(e.target as Node))
              e.preventDefault();
          }}
          className="min-w-[var(--radix-popover-trigger-width)] rounded-lg p-1"
        >
          <TimeList
            id={listId}
            label={ariaLabel}
            options={options}
            value={value}
            near={nearIndex}
            follow={follow}
            active={active}
            hover={hover}
            onHover={setHover}
            onPick={pick}
          />
        </PopoverContent>
      )}
    </Popover>
  );
}

/** The list of times, mounted with the open list (after the popover). */
function TimeList({
  id,
  label,
  options,
  value,
  near,
  follow,
  active,
  hover,
  onHover,
  onPick,
}: {
  id: string;
  label?: string;
  options: {value: string; label: string}[];
  value: string;
  /** The option to show in the middle when it opens. */
  near: number;
  /** The option at or before the time typed so far, to scroll to; -1 for none. */
  follow: number;
  /** Picked with the arrow keys. */
  active: number;
  /** Under the mouse: highlighted only. */
  hover: number;
  onHover(i: number): void;
  onPick(t: string): void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // Show the `near` option in the middle, like a native select. The list's
  // height is only capped once the popover is positioned, after this first
  // layout, so until then there's nothing to scroll: wait for it.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const center = () => {
      const option = el.querySelector<HTMLElement>('[data-near]');
      if (!option || el.scrollHeight <= el.clientHeight) return false;
      // Offsets, not client rects: the popover's open animation scales it.
      el.scrollTop =
        option.offsetTop - (el.clientHeight - option.offsetHeight) / 2;
      return true;
    };
    if (center()) return;
    const observer = new ResizeObserver(() => {
      if (center()) observer.disconnect();
    });
    observer.observe(el);
    return () => observer.disconnect();
    // Only as it opens; then typing (below) and the arrow keys move it.
  }, []);
  useLayoutEffect(() => {
    const el = list.current;
    const option =
      follow >= 0 && el?.querySelector<HTMLElement>(`[data-index="${follow}"]`);
    if (el && option)
      el.scrollTop =
        option.offsetTop - (el.clientHeight - option.offsetHeight) / 2;
  }, [follow]);
  useLayoutEffect(() => {
    if (active >= 0)
      list.current
        ?.querySelector(`[data-index="${active}"]`)
        ?.scrollIntoView({block: 'nearest'});
  }, [active]);
  return (
    <div
      ref={list}
      id={id}
      role="listbox"
      aria-label={label}
      // Keep the focus in the field (options, scrollbar), so it doesn't
      // commit what's typed first.
      onMouseDown={e => e.preventDefault()}
      className="scroll-thin relative max-h-[min(320px,var(--radix-popover-content-available-height))] overflow-y-auto"
    >
      {options.map((o, i) => (
        <div
          key={o.value}
          id={`${id}-${i}`}
          role="option"
          aria-selected={o.value === value}
          data-index={i}
          data-near={i === near || undefined}
          onMouseEnter={() => onHover(i)}
          onMouseLeave={() => onHover(-1)}
          onClick={() => onPick(o.value)}
          className={`flex cursor-pointer items-center rounded-md py-1.5 pr-8 pl-2.5 tabular-nums select-none ${
            i === active || i === hover || (active < 0 && o.value === value)
              ? 'bg-raised'
              : ''
          } ${o.value === value ? 'font-medium text-strong' : ''}`}
        >
          {o.label}
        </div>
      ))}
    </div>
  );
}

/** Memoized: re-renders only when its props change. */
export const TimeSelect = memo(TimeSelectImpl);
