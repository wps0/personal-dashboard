import {expect, it, vi} from 'vitest';
import {emptyData} from './model/data';
import {addPlace} from './model/places';
import {addPastSession} from './model/sessions';
import {replaceAll, useClimb} from './store';
import {saveNotesSoon} from './summary_view';

it('saves notes once the typing stops, each session’s its own', () => {
  vi.useFakeTimers();
  const [empty, gym] = addPlace(emptyData(), 'A');
  const start = new Date('2026-11-21T18:00');
  const end = new Date('2026-11-21T20:00');
  const [one, a] = addPastSession(empty, gym, start, end);
  const [both, b] = addPastSession(one, gym, start, end);
  replaceAll(both);
  const notes = () => useClimb.getState().data.sessions.map(s => s.notes);

  saveNotesSoon(a, 'Goo');
  saveNotesSoon(a, 'Good day');
  saveNotesSoon(b, 'Tired');
  expect(notes()).toEqual(['', '']);
  vi.runAllTimers();
  expect(notes()).toEqual(['Good day', 'Tired']);
  vi.useRealTimers();
});
