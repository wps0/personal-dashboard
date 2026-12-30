import {describe, expect, it} from 'vitest';
import {DRAG_SCROLL_PX_PER_S, DRAG_SCROLL_ZONE_PX} from '../config';
import {scrollSpeed} from './edge_scroll';

describe('scrollSpeed', () => {
  const hours = {top: 200, bottom: 900};
  const at = (y: number) => scrollSpeed(y, hours);

  it('doesn’t scroll away from the edges', () => {
    expect(at(200 + DRAG_SCROLL_ZONE_PX)).toBeCloseTo(0);
    expect(at(550)).toBe(0);
    expect(at(900 - DRAG_SCROLL_ZONE_PX)).toBeCloseTo(0);
  });

  it('scrolls faster towards an edge, up at the top and down at the bottom', () => {
    expect(at(200 + DRAG_SCROLL_ZONE_PX / 2)).toBeCloseTo(
      -DRAG_SCROLL_PX_PER_S / 2,
    );
    expect(at(200)).toBe(-DRAG_SCROLL_PX_PER_S);
    expect(at(900)).toBe(DRAG_SCROLL_PX_PER_S);
  });

  it('goes no faster past the edge', () => {
    expect(at(50)).toBe(-DRAG_SCROLL_PX_PER_S);
    expect(at(1200)).toBe(DRAG_SCROLL_PX_PER_S);
  });
});
