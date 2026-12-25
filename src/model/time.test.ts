import {describe, expect, it} from 'vitest';
import {
  endLabel,
  endMinutes,
  fromMinutes,
  layoutSpans,
  moveStart,
  moveStartOvernight,
  parseTime,
  showEnd,
  slotRange,
  snap,
  toMinutes,
} from './time';

describe('time', () => {
  it('converts HH:MM and minutes', () => {
    expect(toMinutes('10:15')).toBe(615);
    expect(fromMinutes(615)).toBe('10:15');
    expect(fromMinutes(-5)).toBe('00:00');
    expect(fromMinutes(24 * 60 + 10)).toBe('23:59');
    expect(snap(622)).toBe(615);
    expect(snap(623)).toBe(630);
  });

  it('lays out overlapping spans side by side, per cluster', () => {
    const l = layoutSpans([
      {id: 'a', start: 600, end: 720}, // 10–12
      {id: 'b', start: 630, end: 660}, // 10:30–11, overlaps a
      {id: 'c', start: 690, end: 750}, // 11:30–12:30, overlaps a, reuses b's lane
      {id: 'd', start: 800, end: 860}, // separate
    ]);
    expect(l.get('a')).toEqual({lane: 0, lanes: 2});
    expect(l.get('b')).toEqual({lane: 1, lanes: 2});
    expect(l.get('c')).toEqual({lane: 1, lanes: 2});
    expect(l.get('d')).toEqual({lane: 0, lanes: 1});
  });

  it('treats touching spans as non-overlapping', () => {
    const l = layoutSpans([
      {id: 'a', start: 600, end: 660},
      {id: 'b', start: 660, end: 720},
    ]);
    expect(l.get('a')).toEqual({lane: 0, lanes: 1});
    expect(l.get('b')).toEqual({lane: 0, lanes: 1});
  });
});

describe('slotRange', () => {
  it('covers whole 15-minute slots, at least one', () => {
    expect(slotRange(782, 790)).toEqual([780, 795]); // tiny drag inside 13:00–13:15
    expect(slotRange(790, 782)).toEqual([780, 795]); // upwards
    expect(slotRange(780, 815)).toEqual([780, 825]); // 13:00 → 13:35 covers three slots
    expect(slotRange(1435, 1440)).toEqual([1425, 1440]); // clamped at midnight
  });
});

describe('moveStart', () => {
  it('keeps the length', () => {
    expect(moveStart({start: '08:00', end: '20:00'}, '09:30')).toEqual({
      start: '09:30',
      end: '21:30',
    });
    // Past the old end: a planning window no longer collapses to 0h.
    expect(moveStart({start: '08:00', end: '10:00'}, '21:00')).toEqual({
      start: '21:00',
      end: '23:00',
    });
  });

  it('stays within the day, 23:59 meaning midnight', () => {
    expect(moveStart({start: '08:00', end: '20:00'}, '21:00')).toEqual({
      start: '21:00',
      end: '23:59',
    });
    expect(moveStart({start: '21:00', end: '23:59'}, '18:00')).toEqual({
      start: '18:00',
      end: '21:00',
    });
  });

  it('gives an empty or inverted range 15 min', () => {
    expect(moveStart({start: '10:00', end: '10:00'}, '12:00')).toEqual({
      start: '12:00',
      end: '12:15',
    });
    expect(moveStart({start: '10:00', end: '09:00'}, '12:00')).toEqual({
      start: '12:00',
      end: '12:15',
    });
  });
});

describe('moveStartOvernight', () => {
  const move = (start: string, end: string, to: string) =>
    moveStartOvernight({start, end}, to).end;

  it('keeps the length, past midnight too', () => {
    expect(move('23:00', '07:00', '22:00')).toBe('06:00');
    expect(move('20:00', '22:00', '23:00')).toBe('01:00');
  });

  it('counts an end of 23:59 as midnight', () => {
    expect(move('20:00', '23:59', '19:00')).toBe('23:00');
    expect(move('20:00', '22:00', '22:00')).toBe('23:59');
    expect(move('00:00', '23:59', '01:00')).toBe('00:45');
  });
});

describe('parseTime', () => {
  it('reads times however they are typed', () => {
    const cases: [string, string][] = [
      ['9', '09:00'],
      ['09', '09:00'],
      ['930', '09:30'],
      ['0930', '09:30'],
      ['9:30', '09:30'],
      ['09:07', '09:07'],
      ['9.07', '09:07'],
      ['21:53', '21:53'],
      [' 21 : 53 ', '21:53'],
      ['0', '00:00'],
      ['23:59', '23:59'],
    ];
    for (const [typed, time] of cases)
      expect(parseTime(typed), typed).toBe(time);
  });

  it('refuses what is not a time of day', () => {
    for (const typed of [
      '',
      '24',
      '24:00',
      '9:60',
      '9pm',
      '9h30',
      'abc',
      '9:5',
      '12345',
      '-1',
    ])
      expect(parseTime(typed), typed).toBeNull();
  });
});

describe('an end at midnight', () => {
  it('is stored as 23:59, counted as 24:00 and shown as 00:00', () => {
    expect(endMinutes('23:59')).toBe(24 * 60);
    expect(endMinutes('17:30')).toBe(17 * 60 + 30);
    expect(showEnd('23:59')).toBe('00:00');
    expect(showEnd('17:30')).toBe('17:30');
    expect(endLabel(24 * 60)).toBe('00:00');
    expect(endLabel(24 * 60 - 1)).toBe('00:00');
    expect(endLabel(23 * 60)).toBe('23:00');
    expect(endLabel(26 * 60)).toBe('02:00');
  });

  it('keeps a whole length when the start moves', () => {
    expect(moveStart({start: '23:00', end: '23:59'}, '22:00')).toEqual({
      start: '22:00',
      end: '23:00',
    });
  });
});
