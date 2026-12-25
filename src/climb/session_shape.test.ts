import {expect, it} from 'vitest';
import {emptyData, GradeSystem} from './model/data';
import {gradeOf, scale} from './model/grades';
import {addPlace} from './model/places';
import {addPastSession, logClimb} from './model/sessions';
import {gradeRange} from './session_shape';

it('draws sessions over the grades they span together', () => {
  const at = new Date('2026-12-11T18:00:00');
  const end = new Date('2026-12-11T20:00:00');
  const [empty, gym] = addPlace(emptyData(), 'A');
  let data = empty;
  for (const grades of [['V1', 'V4'], ['V3', 'V6+'], []]) {
    const [next, id] = addPastSession(data, gym, at, end);
    data = next;
    for (const g of grades)
      [data] = logClimb(data, id, gradeOf(GradeSystem.V, g), 1, at);
  }
  const place = (g: string) => scale(GradeSystem.V).indexOf(g);
  expect(gradeRange(data.sessions, GradeSystem.V)).toEqual([
    place('V1'),
    place('V6+'),
  ]);
  // With no climbs, any range will do.
  expect(gradeRange([data.sessions[2]], GradeSystem.V)).toEqual([0, 1]);
});
