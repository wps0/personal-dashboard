/**
 * @fileoverview Scrolling the calendar's hours while something is dragged
 * near their top or bottom.
 */
import {DRAG_SCROLL_PX_PER_S, DRAG_SCROLL_ZONE_PX} from '../config';

/**
 * How fast to scroll (px per second, up is negative) with the pointer at `y`:
 * not at all in the middle, faster towards an edge, and no faster past it.
 */
export function scrollSpeed(
  y: number,
  {top, bottom}: {top: number; bottom: number},
): number {
  const depth = (px: number) =>
    Math.max(0, Math.min(1, 1 - px / DRAG_SCROLL_ZONE_PX));
  return DRAG_SCROLL_PX_PER_S * (depth(bottom - y) - depth(y - top));
}

/**
 * Scrolls the hours for as long as a drag lasts: until the returned function
 * is called. `pointer` gives its height in the window, or null while it's not
 * over the hours. What's picked up near an edge scrolls them only once it's
 * moved closer to it, not on its way from there. `each` runs after every
 * frame, with its length in ms.
 */
export function scrollWhileDragging(
  pointer: () => number | null,
  each?: (ms: number) => void,
): () => void {
  const hours = document.querySelector('[data-hours]');
  if (!hours) return () => {};
  let last = performance.now();
  // The part of a pixel left over from the frames before.
  let rest = 0;
  // Where the pointer was first, until it's away from the edges.
  let first: number | null = null;
  let away = false;
  const step = (now: number) => {
    const y = pointer();
    let speed = y === null ? 0 : scrollSpeed(y, hours.getBoundingClientRect());
    if (y !== null) {
      first ??= y;
      away ||= speed === 0;
      if (!away && speed * (y - first) <= 0) speed = 0;
    }
    const ms = now - last;
    last = now;
    rest = speed ? rest + (speed * ms) / 1000 : 0;
    const px = Math.trunc(rest);
    rest -= px;
    if (px) hours.scrollTop += px;
    each?.(ms);
    if (hours.isConnected) frame = requestAnimationFrame(step);
  };
  let frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}
