import {describe, expect, it} from 'vitest';
import {endOptions} from './time_select';

const labels = (start: string, overnight: boolean) =>
  endOptions(start, overnight).map(o => o.label);

describe('endOptions', () => {
  it('goes on past midnight, up to a day after the start', () => {
    const list = labels('22:00', true);
    expect(list[0]).toBe('22:15 (15 min)');
    expect(list[7]).toBe('00:00 (2 h)');
    expect(list[8]).toBe('00:15 (2 h 15 min)');
    expect(list.at(-1)).toBe('21:45 (23 h 45 min)');
  });

  it('stores midnight as 23:59', () => {
    expect(endOptions('22:00', true)[7].value).toBe('23:59');
  });

  it('ends at midnight for time planned for a task', () => {
    expect(labels('22:30', false).at(-1)).toBe('00:00 (1 h 30 min)');
  });

  it('offers midnight for a start off the quarter hour', () => {
    expect(labels('23:10', true).slice(2, 5)).toEqual([
      '23:55 (45 min)',
      '00:00 (50 min)',
      '00:10 (1 h)',
    ]);
  });
});
