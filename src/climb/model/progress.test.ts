import {create} from '@bufbuild/protobuf';
import {timestampFromDate} from '@bufbuild/protobuf/wkt';
import {describe, expect, it} from 'vitest';
import * as pb from '../../gen/climb/climb_pb';
import {emptyData, GradeSystem, type ClimbData} from './data';
import {datesText} from './dates';
import {gradeOf} from './grades';
import {addPlace} from './places';
import {
  bucketsOf,
  byGrade,
  columnsOf,
  comparisonOf,
  lastSessionOf,
  numbersOf,
  periodText,
  presetPeriod,
  sinceLogBegan,
  trendOf,
  triesByGrade,
} from './progress';

const FONT = GradeSystem.FONT;
const ALL = {};

/** Sessions at gym A (and one at B), each with climbs as [grade, tries]. */
function fixture(): ClimbData {
  const [withA, gymA] = addPlace(emptyData(), 'A');
  const [data, gymB] = addPlace(withA, 'B');
  const sessions: [string, string, [string, number][]][] = [
    [
      gymA,
      '2026-10-05T18:00',
      [
        ['6A', 1],
        ['6A', 3],
        ['5+', 1],
      ],
    ],
    [
      gymA,
      '2026-11-02T18:00',
      [
        ['6A', 1],
        ['6B', 2],
        ['6A+', 1],
        ['5+', 1],
      ],
    ],
    [
      gymA,
      '2026-11-16T18:00',
      [
        ['6B', 1],
        ['6B+', 4],
        ['6A', 1],
        ['6C', 6],
        ['6A+', 2],
        ['5', 1],
      ],
    ],
    [gymB, '2026-11-17T18:00', [['7A', 2]]],
  ];
  sessions.forEach(([placeId, start, climbs], i) => {
    const from = new Date(start);
    data.sessions.push(
      create(pb.SessionSchema, {
        id: `s${i}`,
        placeId,
        start: timestampFromDate(from),
        end: timestampFromDate(new Date(from.getTime() + 7_200_000)),
        climbs: climbs.map(([grade, tries], j) =>
          create(pb.ClimbSchema, {
            id: `s${i}c${j}`,
            at: timestampFromDate(from),
            grade: gradeOf(FONT, grade),
            tries,
          }),
        ),
      }),
    );
  });
  return data;
}

/** One session in V grades, on 2 November, with climbs as [grade, tries]. */
function vSession(climbs: [string, number][]): ClimbData {
  const [data, placeId] = addPlace(emptyData(), 'V');
  const at = timestampFromDate(new Date('2026-11-02T18:00'));
  data.sessions.push(
    create(pb.SessionSchema, {
      id: 'v',
      placeId,
      start: at,
      end: at,
      climbs: climbs.map(([grade, tries], i) =>
        create(pb.ClimbSchema, {
          id: `v${i}`,
          at,
          grade: gradeOf(GradeSystem.V, grade),
          tries,
        }),
      ),
    }),
  );
  return data;
}

describe('periods', () => {
  it('come from presets, and are compared with the same length before or a year earlier', () => {
    const data = fixture();
    expect(presetPeriod('30d', '2026-11-23', data)).toEqual({
      from: '2026-10-25',
      to: '2026-11-23',
    });
    expect(presetPeriod('year', '2026-11-23', data).from).toBe('2026-01-01');
    expect(presetPeriod('all', '2026-11-23', data).from).toBe('2026-10-05');
    const p = {from: '2026-11-01', to: '2026-11-30'};
    expect(comparisonOf(p, 'before')).toEqual({
      from: '2026-10-02',
      to: '2026-10-31',
    });
    expect(comparisonOf(p, 'year')).toEqual({
      from: '2025-11-01',
      to: '2025-11-30',
    });
    expect(comparisonOf(p, 'none')).toBeNull();
    expect(periodText(p)).toBe('1 Nov – 30 Nov 2026');
    expect(periodText({from: '2025-12-01', to: '2026-01-31'})).toBe(
      '1 Dec 2025 – 31 Jan 2026',
    );
  });

  it('say their days in words', () => {
    expect(datesText('2026-12-08', '2026-12-14')).toBe('8 to 14 Dec');
    expect(datesText('2026-11-30', '2026-12-06')).toBe('30 Nov to 6 Dec');
    expect(datesText('2026-12-08', '2026-12-08')).toBe('8 Dec');
  });

  it('go by week, or by month when long', () => {
    const weeks = bucketsOf({from: '2026-11-04', to: '2026-11-23'});
    expect(weeks.map(b => b.from)).toEqual([
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
    ]);
    const months = bucketsOf({from: '2025-11-10', to: '2026-11-23'});
    expect(months[0].label).toBe('Nov');
    expect(months[2].label).toBe('Jan 2026');
    // Only the days in the period: Progress counts no others.
    expect(weeks.map(b => b.dates)).toEqual([
      '4 to 8 Nov',
      '9 to 15 Nov',
      '16 to 22 Nov',
      '23 Nov',
    ]);
    expect(months[2].dates).toBe('January 2026');
    expect(months).toHaveLength(13);
  });
});

describe('numbers over a period', () => {
  const data = fixture();
  const GYM_A = {placeId: data.places[0].id};
  const nov = {from: '2026-11-01', to: '2026-11-30'};
  const oct = {from: '2026-10-01', to: '2026-10-31'};

  it('count climbs and sessions at gyms, with the typical, top-5 and hardest grades', () => {
    const n = numbersOf(data, nov, GYM_A, FONT);
    expect(n.climbs).toBe(10);
    expect(n.sessions).toBe(2);
    expect(n.perSession).toBe(5);
    // Ranks: 5+=4, 6A=5, 6A+=6, 6B=7, 6B+=8, 6C=9.
    expect(n.typical).toBe(6);
    expect(n.top).toBe(7); // (9 + 8 + 7 + 7 + 6) / 5 = 7.4
    expect(n.hardest).toBe(9);
    expect(n.flashedShare).toBe(0.6);
    expect(n.triesPerClimb).toBe(20 / 10);
    expect(
      numbersOf(data, nov, {placeId: data.places[1].id}, FONT).climbs,
    ).toBe(1);
    expect(numbersOf(data, nov, ALL, FONT).climbs).toBe(11);
  });

  it('give climbs and tries by grade against the comparison', () => {
    const rows = byGrade(data, nov, oct, GYM_A, FONT);
    expect(rows.find(r => r.label === '6A')).toEqual({
      label: '6A',
      now: 2,
      past: 2,
      flashed: 2,
    });
    const tries = triesByGrade(data, nov, oct, GYM_A, FONT);
    expect(tries.find(r => r.label === '6A')).toEqual({
      label: '6A',
      now: 1,
      past: 2,
    });
    expect(tries.find(r => r.label === '6C')).toEqual({
      label: '6C',
      now: 6,
      past: null,
    });
  });

  it('count the flashes in each row, in "+" and "and below" rows too', () => {
    const v = vSession([
      ['V9', 2],
      ['V8', 1],
      ['V7', 1],
      ['V6', 1],
      ['V5', 1],
      ['V4', 1],
      ['V4+', 1],
      ['V4+', 3],
      ['V2', 1],
      ['V1', 1],
      ['V1', 2],
    ]);
    const rows = byGrade(v, nov, null, ALL, GradeSystem.V);
    expect(rows.map(r => [r.label, r.now, r.flashed])).toEqual([
      ['V9', 1, 0],
      ['V8', 1, 1],
      ['V7', 1, 1],
      ['V6', 1, 1],
      ['V5', 1, 1],
      ['V4', 3, 2],
      ['V2 and below', 3, 2],
    ]);
  });

  it('find the last session, at the chosen gym, in days before today', () => {
    const all = lastSessionOf(data, ALL, '2026-11-20');
    expect(all && [all.session.id, all.daysAgo]).toEqual(['s3', 3]);
    const atA = lastSessionOf(data, GYM_A, '2026-11-20');
    expect(atA && [atA.session.id, atA.daysAgo]).toEqual(['s2', 4]);
    expect(lastSessionOf(emptyData(), ALL, '2026-11-20')).toBeUndefined();
  });

  it('stack the grades up to the hardest climbed, from the easiest if they fit', () => {
    expect(columnsOf(data, oct, GYM_A, FONT).groups).toEqual(['5+', '6A']);
    expect(
      columnsOf(data, nov, {placeId: data.places[1].id}, FONT).groups,
    ).toEqual(['7A']);
    // More grades than columns: "≤" takes the easiest; the hardest show.
    expect(columnsOf(data, nov, ALL, FONT).groups).toEqual([
      '≤6A+',
      '6B',
      '6B+',
      '6C',
      '6C+',
      '7A',
    ]);
  });

  it("count a V grade's + with it, so the columns reach further down", () => {
    const v = vSession([
      ['V2', 1],
      ['V3+', 1],
      ['V4', 1],
      ['V4+', 4],
      ['V5', 3],
      ['V5+', 5],
      ['V6', 6],
    ]);
    const cols = columnsOf(v, nov, ALL, GradeSystem.V);
    expect(cols.groups).toEqual(['V2', 'V3', 'V4', 'V5', 'V6']);
    expect(cols.columns[1].counts).toEqual([1, 1, 2, 2, 1]);
    expect(triesByGrade(v, nov, null, ALL, GradeSystem.V)).toEqual([
      {label: 'V6', now: 6, past: null},
      {label: 'V5', now: 4, past: null},
      {label: 'V4', now: 2.5, past: null},
      {label: 'V3', now: 1, past: null},
      {label: 'V2', now: 1, past: null},
    ]);
  });

  it('stack climbs per week by grade group, and follow the grades week by week', () => {
    const cols = columnsOf(data, nov, GYM_A, FONT);
    expect(cols.groups).toHaveLength(6);
    // The first week starts on Monday 26 Oct.
    expect(cols.columns.map(c => c.counts.reduce((a, n) => a + n, 0))).toEqual([
      0, 4, 0, 6, 0, 0,
    ]);
    // Up to the hardest climbed; easier than its six grades, folded in.
    expect(cols.groups).toEqual(['≤5+', '6A', '6A+', '6B', '6B+', '6C']);
    const trend = trendOf(data, nov, GYM_A, FONT);
    expect(trend[0]).toMatchObject({typical: null, top: null});
    expect(trend[1].typical).toBe(5);
  });
});

describe('the comparison', () => {
  it('is only with time since the log’s first session', () => {
    const data = fixture(); // from 5 Oct
    const before = (preset: 'all' | '3m' | '30d') =>
      sinceLogBegan(
        comparisonOf(presetPeriod(preset, '2026-11-23', data), 'before'),
        data,
      );
    expect(before('all')).toBeNull();
    expect(before('3m')).toBeNull();
    expect(before('30d')).toEqual({from: '2026-09-25', to: '2026-10-24'});
    expect(sinceLogBegan(null, data)).toBeNull();
  });
});
