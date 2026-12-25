import {renderToString} from 'react-dom/server';
import {expect, it} from 'vitest';
import {emptyData} from './model/data';
import {addPlace} from './model/places';
import {PlaceView} from './place_view';
import {useClimb} from './store';

it('has Delete in red only: of two text colours, CSS picks its own', () => {
  const [data, id] = addPlace(emptyData(), 'A');
  // Rendered to a string, a store shows its initial state.
  Object.assign(useClimb.getInitialState(), {data});
  const html = renderToString(<PlaceView id={id} />);
  const button = /<button[^>]*class="([^"]*)"[^>]*>(?:(?!<button).)*Delete/;
  const colours = button.exec(html)?.[1].match(/text-(fg|danger)/g);
  expect(colours).toEqual(['text-danger']);
});
