/**
 * @fileoverview Dragging over the calendar's hours by hand (not dnd-kit's):
 * selecting time for a new event, and resizing blocks by their edges.
 */
import type {PointerEvent as ReactPointerEvent} from 'react';
import {
  DRAG_PAST_MIDNIGHT_DELAY_MS,
  DRAG_PAST_MIDNIGHT_STEP_MS,
} from '../config';
import {suppressClicks} from '../dnd';
import {holdDrag} from '../drag_cancel';
import type {ISODate} from '../model/types';
import {scrollWhileDragging} from './edge_scroll';

const DAY_MIN = 24 * 60;

/** How far (px) the pointer moves before it's a drag, not a click. */
const CLICK_PX = 3;

interface HoursDrag {
  /**
   * The pointer moved to minute `at` of `date`, the column it's in, or the
   * hours scrolled under it. Over 24 h once it's held below the day.
   */
  move(date: ISODate, at: number): void;
  /** It ended: let go after moving, or cancelled. */
  end(result: 'moved' | 'click' | 'cancelled'): void;
}

/** The column at `x`; the nearest one beside them. */
function columnAt(hours: Element, x: number): HTMLElement {
  const cols = [...hours.querySelectorAll<HTMLElement>('[data-col]')];
  return (
    cols.filter(c => c.getBoundingClientRect().left <= x).at(-1) ?? cols[0]
  );
}

/** Follows the pointer that pressed `e` until it's let go or cancelled. */
export function dragOverHours(
  e: ReactPointerEvent<HTMLElement>,
  hourHeight: number,
  {move, end}: HoursDrag,
) {
  const target = e.currentTarget;
  target.setPointerCapture(e.pointerId);
  const hours = target.closest('[data-hours]')!;
  const from = {x: e.clientX, y: e.clientY, column: columnAt(hours, e.clientX)};
  let {clientX: x, clientY: y} = e;
  let moved = false;
  // How long (ms) it's been held below the day, and the minutes that adds.
  let held = 0;
  let extra = 0;

  const report = () => {
    if (!moved) return;
    const column = columnAt(hours, x);
    const {top} = column.getBoundingClientRect();
    const at = Math.max(0, Math.min(DAY_MIN, ((y - top) / hourHeight) * 60));
    move(column.dataset.col!, extra ? DAY_MIN + extra : at);
  };
  const hold = (ms: number) => {
    const below = y >= columnAt(hours, x).getBoundingClientRect().bottom;
    held = moved && below ? held + ms : 0;
    const steps = Math.ceil(
      (held - DRAG_PAST_MIDNIGHT_DELAY_MS) / DRAG_PAST_MIDNIGHT_STEP_MS,
    );
    const next = Math.max(0, steps) * 15;
    if (next === extra) return;
    extra = next;
    report();
  };
  const onMove = (ev: PointerEvent) => {
    ({clientX: x, clientY: y} = ev);
    moved ||=
      Math.abs(y - from.y) > CLICK_PX ||
      (Math.abs(x - from.x) > CLICK_PX && columnAt(hours, x) !== from.column);
    report();
  };
  const finish = (result: 'moved' | 'click' | 'cancelled') => {
    release();
    stopScrolling();
    hours.removeEventListener('scroll', report);
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', cancel);
    target.removeEventListener('lostpointercapture', cancel);
    if (result !== 'click') suppressClicks();
    end(result);
  };
  const up = () => finish(moved ? 'moved' : 'click');
  const cancel = () => finish('cancelled');
  const release = holdDrag(cancel);
  const stopScrolling = scrollWhileDragging(() => (moved ? y : null), hold);
  hours.addEventListener('scroll', report);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', cancel);
  target.addEventListener('lostpointercapture', cancel);
}
