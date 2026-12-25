import {renderToString} from 'react-dom/server';
import {expect, it} from 'vitest';
import {emptyData, GradeSystem} from './model/data';
import {gradeOf} from './model/grades';
import {addPlace} from './model/places';
import {logClimb, startSession} from './model/sessions';
import {SessionView} from './session_view';
import {useClimb} from './store';

it('shows the undo bar above the grade buttons, so that it never moves them', () => {
  const at = new Date();
  const [empty, gym] = addPlace(emptyData(), 'A');
  const [started, id] = startSession(empty, gym, at);
  const [data] = logClimb(started, id, gradeOf(GradeSystem.FONT, '6A'), 1, at);
  // Rendered to a string, a store shows its initial state.
  Object.assign(useClimb.getInitialState(), {
    data,
    bar: {message: '6A flash logged', key: 1},
  });
  const html = renderToString(<SessionView />);
  const bar = html.indexOf('6A flash logged');
  expect(bar).toBeGreaterThan(-1);
  expect(html.indexOf('aria-label="Log a climb"')).toBeGreaterThan(bar);
});
