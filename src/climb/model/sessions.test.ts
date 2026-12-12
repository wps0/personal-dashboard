import {describe, expect, it} from 'vitest';
import {timestampFromDate} from '@bufbuild/protobuf/wkt';
import {emptyData, GradeSystem, type ClimbData} from './data';
import {atTime} from './dates';
import {gradeOf, labelOf} from './grades';
import {addPlace, updatePlace} from './places';
import {
  climbsOf,
  dayOf,
  deleteClimb,
  editSession,
  finishSession,
  forgottenSince,
  formatLength,
  hardest,
  lengthOf,
  logClimb,
  nextPlaceId,
  runningSession,
  startSession,
  timeOf,
  updateClimb,
} from './sessions';

const at = (t: string) => new Date(`2026-11-21T${t}:00`);
const font = (g: string) => gradeOf(GradeSystem.FONT, g);

function twoGyms(): [ClimbData, string, string] {
  const [a, one] = addPlace(emptyData(), 'Blokownia');
  const [b, two] = addPlace(a, 'West');
  return [b, one, two];
}

describe('sessions', () => {
  it('start at a gym, run until finished, and hold their climbs', () => {
    const [data, gym] = twoGyms();
    const [a, s] = startSession(data, gym, at('18:58'));
    const running = runningSession(a)!;
    expect(running.id).toBe(s);
    expect(timeOf(running.start)).toBe('18:58');
    expect(dayOf(running)).toBe('2026-11-21');
    const [b] = logClimb(a, s, font('6A'), 1, at('19:05'));
    const [c] = logClimb(b, s, font('6B+'), 3, at('19:31'));
    expect(climbsOf(c, s).map(x => labelOf(x.grade))).toEqual(['6B+', '6A']);
    const d = finishSession(c, s, at('20:31'));
    expect(runningSession(d)).toBeUndefined();
    expect(timeOf(d.sessions[0].end)).toBe('20:31');
    expect(lengthOf(d.sessions[0])).toBe(93);
  });

  it('aren’t kept when finished with nothing logged', () => {
    const [data, gym] = twoGyms();
    const [a, s] = startSession(data, gym, at('18:00'));
    expect(finishSession(a, s, at('18:10')).sessions).toEqual([]);
  });

  it('offer the last gym again, unless it’s archived', () => {
    const [data, one, two] = twoGyms();
    expect(nextPlaceId(data)).toBe(one);
    const [a] = startSession(data, two, at('11:00'));
    expect(nextPlaceId(a)).toBe(two);
    expect(nextPlaceId(updatePlace(a, two, {archived: true}))).toBe(one);
  });
});

describe('climbs', () => {
  it('change, and are deleted', () => {
    const [data, gym] = twoGyms();
    const [a, s] = startSession(data, gym, at('18:00'));
    const [b, c] = logClimb(a, s, font('6A'), 0, at('18:05'));
    expect(b.sessions[0].climbs[0].tries).toBe(1);
    const d = updateClimb(b, c, {
      grade: font('6B'),
      tries: 2,
      name: 'the arête',
    });
    expect(labelOf(d.sessions[0].climbs[0].grade)).toBe('6B');
    expect(d.sessions[0].climbs[0]).toMatchObject({
      tries: 2,
      name: 'the arête',
    });
    expect(deleteClimb(d, c).sessions[0].climbs).toEqual([]);
  });

  it('give the hardest grade, converting ones logged in the other scale', () => {
    const [data, gym] = twoGyms();
    const [a, s] = startSession(data, gym, at('18:00'));
    const [b] = logClimb(a, s, font('6B+'), 1, at('18:05'));
    const [c] = logClimb(b, s, gradeOf(GradeSystem.V, 'V5'), 1, at('18:10'));
    const climbs = c.sessions[0].climbs;
    expect(hardest(climbs, GradeSystem.FONT)).toBe('6C');
    expect(hardest(climbs, GradeSystem.V)).toBe('V5');
    expect(hardest([], GradeSystem.FONT)).toBeUndefined();
  });
});

describe('lengths', () => {
  it('read as hours and minutes', () => {
    expect(formatLength(93)).toBe('1h 33m');
    expect(formatLength(45)).toBe('45m');
  });
});

describe('after a session', () => {
  it('reads typed times of day, and nothing else', () => {
    expect(atTime('2026-11-21', '18:30')).toEqual(at('18:30'));
    expect(atTime('2026-11-21', ' 905 ')).toEqual(at('09:05'));
    expect(atTime('2026-11-21', '24:00')).toBeNull();
    expect(atTime('2026-11-21', '18.30')).toBeNull();
  });

  it('can move a session to another gym and time, its climbs kept', () => {
    const [d0, one, two] = twoGyms();
    const [d1, id] = startSession(d0, one, at('18:00'));
    const [d2] = logClimb(d1, id, font('6A'), 2, at('18:10'));
    const d3 = finishSession(d2, id, at('19:00'));
    const d4 = editSession(d3, id, {
      placeId: two,
      start: timestampFromDate(at('17:30')),
      end: timestampFromDate(at('19:45')),
    });
    const s = d4.sessions[0];
    expect([s.placeId, timeOf(s.start), timeOf(s.end)]).toEqual([
      two,
      '17:30',
      '19:45',
    ]);
    expect(climbsOf(d4, id)).toHaveLength(1);
  });

  it('keeps a comment on a climb', () => {
    const [d0, one] = twoGyms();
    const [d1, id] = startSession(d0, one, at('18:00'));
    const [d2, climb] = logClimb(d1, id, font('6A'), 2, at('18:10'));
    const d3 = updateClimb(d2, climb, {comment: 'left heel hook'});
    expect(climbsOf(d3, id)[0].comment).toBe('left heel hook');
  });
});

describe('a forgotten session', () => {
  it('is one with nothing logged for a few hours, since its last climb', () => {
    const [d0, one] = twoGyms();
    const [d1, id] = startSession(d0, one, at('18:00'));
    const [d2] = logClimb(d1, id, font('6A'), 1, at('19:30'));
    const s = d2.sessions[0];
    expect(forgottenSince(s, at('22:00'))).toBeNull();
    expect(forgottenSince(s, at('22:31'))).toEqual(at('19:30'));
    // With no climbs, from the start.
    expect(forgottenSince(d1.sessions[0], at('21:01'))).toEqual(at('18:00'));
  });
});
