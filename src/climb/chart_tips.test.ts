import {describe, expect, it} from 'vitest';
import {placeCard} from './chart_tips';

const pane = {left: 0, top: 50, width: 400, height: 600};
const card = {width: 140, height: 160};

describe('the card with a chart’s numbers', () => {
  const column = {left: 100, top: 300, width: 30, height: 160};

  it('goes beside a column: to its right, or its left without room', () => {
    expect(placeCard(card, column, pane, 'x')).toEqual({left: 138, top: 300});
    expect(placeCard(card, {...column, left: 300}, pane, 'x')).toEqual({
      left: 152,
      top: 300,
    });
  });

  it('stays in the pane when the column is partly scrolled away', () => {
    expect(placeCard(card, {...column, top: -20}, pane, 'x').top).toBe(58);
    expect(placeCard(card, {...column, top: 580}, pane, 'x').top).toBe(482);
  });

  it('goes above a column too wide to have room beside it', () => {
    const wide = {...column, left: 20, width: 360};
    expect(placeCard(card, wide, pane, 'x')).toEqual({left: 130, top: 132});
  });

  it('goes above a row, or below the first on the screen', () => {
    const row = {left: 20, top: 300, width: 360, height: 30};
    expect(placeCard(card, row, pane, 'y')).toEqual({left: 130, top: 132});
    expect(placeCard(card, {...row, top: 100}, pane, 'y')).toEqual({
      left: 130,
      top: 138,
    });
  });
});
