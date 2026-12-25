import {expect, it} from 'vitest';
import {madeFrom} from './buffered';

it('tells a field’s own text, tidied up as it was stored, from a change made elsewhere', () => {
  expect(madeFrom('Lunch with ', 'Lunch with')).toBe(true);
  expect(madeFrom('', '(No title)')).toBe(true);
  expect(madeFrom('Lunch with ', 'Dinner')).toBe(false);
});
