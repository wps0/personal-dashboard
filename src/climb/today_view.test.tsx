import {renderToString} from 'react-dom/server';
import {afterEach, expect, it, vi} from 'vitest';
import {emptyData} from './model/data';
import {addPlace} from './model/places';
import {addPastSession} from './model/sessions';
import {MonthSoFar} from './today_view';

afterEach(() => vi.useRealTimers());

it.each([
  ['2026-12-31', 'by 30 Nov'],
  ['2027-03-30', 'by 28 Feb'],
  ['2027-01-31', 'by 31 Dec'],
  ['2026-12-09', 'by 9 Nov'],
])('on %s, the month is compared with the last one %s', (date, by) => {
  vi.useFakeTimers({now: new Date(`${date}T12:00:00`)});
  const [data, gym] = addPlace(emptyData(), 'A');
  const start = new Date(`${date}T09:00:00`);
  const end = new Date(`${date}T10:00:00`);
  const [climbed] = addPastSession(data, gym, start, end);
  const html = renderToString(<MonthSoFar data={climbed} />);
  expect(html.match(/by \d+ \w+/)?.[0]).toBe(by);
});
