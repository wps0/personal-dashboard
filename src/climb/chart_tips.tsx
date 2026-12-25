/**
 * @fileoverview A chart's numbers on hover: a layer behind it that knows
 * which column or row is pointed at, tapped, or reached with the keyboard,
 * and a card beside that one.
 */

import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {CLIMB_TIP_GAP_PX} from '../config';

/** What the card says about one column or row. */
export interface Tip {
  /** What it's about: "8 to 14 Dec", "V4". */
  title: string;
  /** Its main number: "22 climbs". */
  main?: string;
  rows: readonly TipRow[];
}

interface TipRow {
  label: string;
  value: string;
  /** The colour of its series in the chart. */
  colour?: string;
}

/** Columns lie along x, rows along y. */
type Axis = 'x' | 'y';

/** What a screen reader says for a column or row. */
function spoken(tip: Tip): string {
  const rows = tip.rows.map(r => `${r.label} ${r.value}`);
  return `${tip.title}: ${[tip.main, ...rows].filter(Boolean).join(', ')}`;
}

/**
 * Goes just before a chart, in a `relative` parent of its size. The chart is
 * `pointer-events-none relative`: on top, but the pointer reaches the layer.
 * Tab goes to one column or row, the arrow keys on from it, and Esc closes
 * the card.
 */
export function ChartTips({
  label,
  axis,
  tips,
  span,
  mark,
}: {
  label: string;
  axis: Axis;
  /** One for each column or row, in order. */
  tips: readonly Tip[];
  /** Where column `i` starts and ends, from 0 to 1; equal parts if not given. */
  span?(i: number): readonly [number, number];
  /** Marks column `i`; a faint band behind it if not given. */
  mark?(i: number): ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  // Where Tab goes: the latest column or the first row, then the last used.
  const [stop, setStop] = useState(axis === 'x' ? Infinity : 0);
  const last = tips.length - 1;
  const tip = active === null ? undefined : tips[active];

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const [back, on] =
      axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    if (e.key === 'Escape') setActive(null);
    if (e.key !== back && e.key !== on) return;
    e.preventDefault();
    const next = e.currentTarget.parentElement!.children[
      Math.max(0, Math.min(last, i + (e.key === on ? 1 : -1)))
    ] as HTMLElement;
    next.focus();
  };

  return (
    <div
      role="group"
      aria-label={label}
      className="absolute inset-0"
      onPointerLeave={e => {
        // A finger leaves at once: a tapped card stays until the next tap.
        if (e.pointerType !== 'touch') setActive(null);
      }}
    >
      {tips.map((t, i) => {
        const [from, to] = span?.(i) ?? [
          i / tips.length,
          (i + 1) / tips.length,
        ];
        const start = `${from * 100}%`;
        const size = `${(to - from) * 100}%`;
        return (
          <button
            key={i}
            type="button"
            aria-label={spoken(t)}
            tabIndex={i === Math.min(stop, last) ? 0 : -1}
            className={`absolute rounded-lg ${axis === 'x' ? 'inset-y-0' : 'inset-x-0'} ${i === active && !mark ? 'bg-fg/7' : ''}`}
            style={
              axis === 'x'
                ? {left: start, width: size}
                : {top: start, height: size}
            }
            onPointerEnter={e => {
              if (e.pointerType !== 'touch') setActive(i);
            }}
            onFocus={e => {
              // Scrolled to before the card is placed, not after.
              if (e.currentTarget.matches(':focus-visible'))
                e.currentTarget.scrollIntoView({block: 'nearest'});
              setActive(i);
              setStop(i);
            }}
            onBlur={() => setActive(null)}
            onClick={e => {
              // Safari doesn't focus a tapped button.
              e.currentTarget.focus();
              setActive(i);
            }}
            onKeyDown={e => onKeyDown(e, i)}
          />
        );
      })}
      {active !== null && mark?.(active)}
      {active !== null && tip && <Card tip={tip} axis={axis} index={active} />}
    </div>
  );
}

/** The card for the column or row at `index` of the layer it's in. */
function Card({tip, axis, index}: {tip: Tip; axis: Axis; index: number}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current!;
    const layer = card.parentElement!;
    const origin = layer.getBoundingClientRect();
    const at = placeCard(
      card.getBoundingClientRect(),
      layer.children[index].getBoundingClientRect(),
      paneOf(layer).getBoundingClientRect(),
      axis,
    );
    card.style.left = `${at.left - origin.left}px`;
    card.style.top = `${at.top - origin.top}px`;
  });
  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-10 w-max max-w-64 rounded-xl border border-line bg-panel px-3 py-2 text-[13px] shadow-lg"
    >
      <div className="text-[12px] text-dim">{tip.title}</div>
      {tip.main && (
        <div className="text-[15px] font-semibold text-strong">{tip.main}</div>
      )}
      {tip.rows.map(r => (
        <div key={r.label} className="mt-0.5 flex items-center gap-2">
          {r.colour && (
            <span
              className="h-1 w-3 rounded-full"
              style={{background: r.colour}}
            />
          )}
          <span className="flex-1 text-fg">{r.label}</span>
          <span
            className={`pl-2 tabular-nums ${r.value === '0' ? 'text-dim' : 'font-semibold text-strong'}`}
          >
            {r.value}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The scrolling part of the screen `el` is in. */
function paneOf(el: Element): Element {
  let pane = el.parentElement;
  while (pane && getComputedStyle(pane).overflowY !== 'auto')
    pane = pane.parentElement;
  return pane ?? document.documentElement;
}

interface Size {
  width: number;
  height: number;
}
interface Box extends Size {
  left: number;
  top: number;
}

/**
 * Where a card goes: beside a column if there's room, else above it, as for
 * a row, else below; inside the pane.
 */
export function placeCard(
  card: Size,
  part: Box,
  pane: Box,
  axis: Axis,
): {left: number; top: number} {
  const gap = CLIMB_TIP_GAP_PX;
  const minLeft = pane.left + gap;
  const minTop = pane.top + gap;
  const maxLeft = pane.left + pane.width - gap - card.width;
  const maxTop = pane.top + pane.height - gap - card.height;
  if (axis === 'x') {
    const top = Math.max(minTop, Math.min(maxTop, part.top));
    const right = part.left + part.width + gap;
    if (right <= maxLeft) return {left: right, top};
    const left = part.left - gap - card.width;
    if (left >= minLeft) return {left, top};
  }
  const middle = part.left + (part.width - card.width) / 2;
  const above = part.top - gap - card.height;
  return {
    left: Math.max(minLeft, Math.min(maxLeft, middle)),
    top:
      above >= minTop ? above : Math.min(maxTop, part.top + part.height + gap),
  };
}
