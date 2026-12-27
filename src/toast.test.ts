import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {UNDO_TYPING_PAUSE_MS} from './config';
import {emptyData} from './model/types';
import {useStore} from './store';
import {
  clearHistory,
  dismissLastStep,
  redoLast,
  undoLast,
  undoStep,
  useLastStep,
  useToasts,
  withUndo,
} from './toast';

function titles() {
  return useStore.getState().data.events.map(e => e.title);
}
function add(title: string) {
  return useStore
    .getState()
    .addEvent({title, date: '2026-10-12', start: '10:00', end: '11:00'});
}

describe('undo history', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });

  it('undoes several steps in order', () => {
    withUndo('a', () => add('A'));
    withUndo('b', () => add('B'), {quiet: true});
    withUndo('c', () => add('C'));
    expect(titles()).toEqual(['A', 'B', 'C']);
    undoLast();
    expect(titles()).toEqual(['A', 'B']);
    undoLast();
    undoLast();
    expect(titles()).toEqual([]);
    expect(undoLast()).toBe(false);
  });

  it('refuses to undo over a change it did not record', () => {
    withUndo('a', () => add('A'));
    add('untracked');
    expect(undoLast()).toBe(false);
    expect(titles()).toEqual(['A', 'untracked']);
    expect(useToasts.getState().toasts.at(-1)?.message).toMatch(/Can’t undo/);
  });

  it('records nothing for a no-op change', () => {
    withUndo('noop', () => {});
    expect(undoLast()).toBe(false);
  });

  it("lets the toast's Undo button undo only its own, latest step", () => {
    withUndo('a', () => add('A'));
    const first = useToasts.getState().toasts.at(-1)!;
    withUndo('b', () => add('B'));
    first.action!.run(); // stale: B came after
    expect(titles()).toEqual(['A', 'B']);
    useToasts
      .getState()
      .toasts.find(t => t.message === 'b')!
      .action!.run();
    expect(titles()).toEqual(['A']);
  });
});

describe('text saved as it’s typed', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    vi.useFakeTimers({now: 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });
  afterEach(() => vi.useRealTimers());
  const DAY = '2026-10-12';
  const note = () => useStore.getState().data.dayNotes[DAY] ?? '';
  const type = (text: string, field = 'note') =>
    withUndo('Note changed', () => useStore.getState().setDayNote(DAY, text), {
      field,
    });

  it('is one step for what’s typed in one go, and keeps earlier steps', () => {
    withUndo('a', () => add('A'));
    type('Buy');
    type('Buy milk');
    undoLast();
    expect(note()).toBe('');
    undoLast();
    expect(titles()).toEqual([]);
  });

  it('is a new step after a pause, another change or in another field', () => {
    type('one');
    vi.advanceTimersByTime(UNDO_TYPING_PAUSE_MS);
    type('two');
    withUndo('a', () => add('A'));
    type('three');
    type('four', 'elsewhere');
    const back = () => {
      undoLast();
      return note();
    };
    expect([back(), back()]).toEqual(['three', 'two']);
    expect(titles()).toEqual(['A']);
    expect([back(), back(), back()]).toEqual(['two', 'one', '']);
  });

  it('doesn’t bring up a toast or the undo bar', () => {
    type('Buy');
    expect(useToasts.getState().toasts).toEqual([]);
    expect(useLastStep.getState().step).toBeNull();
  });
});

describe('the latest step, for the undo bar', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });
  const last = () => useLastStep.getState().step;

  it('is kept for quiet changes too, and undone from the bar', () => {
    withUndo('Session moved', () => add('A'), {quiet: true});
    expect(useToasts.getState().toasts).toEqual([]);
    expect(last()?.message).toBe('Session moved');
    undoStep(last()!);
    expect(titles()).toEqual([]);
    // Now it offers to redo it.
    expect(last()?.message).toBe('Session moved');
    redoLast();
    expect(titles()).toEqual(['A']);
    expect(last()?.message).toBe('Session moved');
  });

  it('is replaced by the next change, and gone after a dismissal', () => {
    withUndo('a', () => add('A'));
    withUndo('b', () => add('B'), {quiet: true});
    expect(last()?.message).toBe('b');
    undoLast();
    withUndo('c', () => add('C'));
    expect(last()?.message).toBe('c');
    dismissLastStep();
    expect(last()).toBeNull();
    // Still undoable with Ctrl+Z.
    undoLast();
    expect(titles()).toEqual(['A']);
  });

  it('refuses a step that is no longer the latest', () => {
    withUndo('a', () => add('A'));
    const first = last()!;
    withUndo('b', () => add('B'));
    undoStep(first);
    expect(titles()).toEqual(['A', 'B']);
    expect(useToasts.getState().toasts.at(-1)?.message).toMatch(/Can’t undo/);
  });

  it('marks undo toasts, so touch screens can leave them to the bar', () => {
    withUndo('a', () => add('A'));
    expect(useToasts.getState().toasts[0]).toMatchObject({undo: true});
  });
});

describe('redo', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    useStore.getState().replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
  });
  const said = () => useToasts.getState().toasts.at(-1)?.message;

  it('redoes several steps in order, and they can be undone again', () => {
    withUndo('a', () => add('A'));
    withUndo('b', () => add('B'), {quiet: true});
    undoLast();
    undoLast();
    expect(titles()).toEqual([]);
    redoLast();
    expect(titles()).toEqual(['A']);
    expect(said()).toBe('Redone: a');
    redoLast();
    expect(titles()).toEqual(['A', 'B']);
    expect(redoLast()).toBe(false);
    expect(said()).toBe('Nothing to redo');
    undoLast();
    undoLast();
    expect(titles()).toEqual([]);
  });

  it('has nothing left after a new change, also once that is undone', () => {
    withUndo('a', () => add('A'));
    undoLast();
    withUndo('b', () => add('B'));
    expect(redoLast()).toBe(false);
    expect(titles()).toEqual(['B']);
    undoLast();
    redoLast();
    expect(titles()).toEqual(['B']);
    expect(redoLast()).toBe(false);
    expect(titles()).toEqual(['B']);
  });

  it('refuses over a change it did not record', () => {
    withUndo('a', () => add('A'));
    undoLast();
    add('untracked');
    expect(redoLast()).toBe(false);
    expect(titles()).toEqual(['untracked']);
    expect(said()).toMatch(/Can’t redo/);
  });
});
