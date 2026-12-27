import {describe, expect, it} from 'vitest';
import {actionFor, adjacentPage, SHORTCUT_HELP} from './shortcuts';

describe('actionFor', () => {
  it('maps Google Calendar keys', () => {
    expect(actionFor({key: 'j'})).toEqual({type: 'next'});
    expect(actionFor({key: 'n'})).toEqual({type: 'next'});
    expect(actionFor({key: 'k'})).toEqual({type: 'prev'});
    expect(actionFor({key: 't'})).toEqual({type: 'today'});
    expect(actionFor({key: 'g'})).toEqual({type: 'goto'});
    expect(actionFor({key: 'c'})).toEqual({type: 'create'});
    expect(actionFor({key: 'w'})).toEqual({type: 'view', view: 'week'});
    expect(actionFor({key: 'x'})).toEqual({type: 'view', view: '3day'});
    expect(actionFor({key: '?', shiftKey: true})).toEqual({type: 'help'});
  });

  it('maps numbers to pages and arrows to moves', () => {
    expect(actionFor({key: '1'})).toEqual({type: 'page', page: 'home'});
    expect(actionFor({key: '2'})).toEqual({type: 'page', page: 'projects'});
    expect(actionFor({key: '3'})).toEqual({type: 'page', page: 'calendar'});
    expect(actionFor({key: '4'})).toEqual({type: 'page', page: 'week'});
    expect(actionFor({key: '5'})).toEqual({type: 'page', page: 'plan'});
    expect(actionFor({key: '6'})).toEqual({type: 'page', page: 'work'});
    expect(actionFor({key: '7'})).toEqual({type: 'page', page: 'settings'});
    expect(actionFor({key: '8'})).toBeNull();
    expect(actionFor({key: 'ArrowLeft'})).toEqual({type: 'move', dir: 'left'});
  });

  it('has the pages in the help in the order of their numbers', () => {
    const [, names] = SHORTCUT_HELP[0].keys.find(([k]) => k === '1 – 7')!;
    names.split(' · ').forEach((name, i) => {
      const page = name.toLowerCase();
      expect(actionFor({key: `${i + 1}`})).toEqual({type: 'page', page});
    });
  });

  it('maps h / l to the previous / next tab', () => {
    expect(actionFor({key: 'h'})).toEqual({type: 'tab', dir: -1});
    expect(actionFor({key: 'l'})).toEqual({type: 'tab', dir: 1});
    expect(actionFor({key: 'l', ctrlKey: true})).toBeNull();
  });

  it('leaves browser combinations alone, except undo and redo', () => {
    expect(actionFor({key: 'j', ctrlKey: true})).toBeNull();
    expect(actionFor({key: 't', metaKey: true})).toBeNull();
    expect(actionFor({key: 'z', ctrlKey: true})).toEqual({type: 'undo'});
    expect(actionFor({key: 'Z', metaKey: true})).toEqual({type: 'undo'});
    const redo = {type: 'redo'};
    expect(actionFor({key: 'Z', ctrlKey: true, shiftKey: true})).toEqual(redo);
    expect(actionFor({key: 'Z', metaKey: true, shiftKey: true})).toEqual(redo);
    expect(actionFor({key: 'y', ctrlKey: true})).toEqual(redo);
    // The browser's history on a Mac.
    expect(actionFor({key: 'y', metaKey: true})).toBeNull();
    expect(actionFor({key: 'q'})).toBeNull();
  });
});

describe('adjacentPage', () => {
  it('steps through the tabs in nav-bar order', () => {
    expect(adjacentPage('home', 1)).toBe('projects');
    expect(adjacentPage('week', -1)).toBe('calendar');
    expect(adjacentPage('plan', 1)).toBe('work');
    expect(adjacentPage('work', 1)).toBe('settings');
  });

  it('wraps around at both ends', () => {
    expect(adjacentPage('settings', 1)).toBe('home');
    expect(adjacentPage('home', -1)).toBe('settings');
  });
});
