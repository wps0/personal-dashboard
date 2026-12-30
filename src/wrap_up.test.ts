import {beforeEach, describe, expect, it, vi} from 'vitest';
import {emptyData} from './model/types';
import {isPick} from './model/picks';
import {backlogItems} from './model/selectors';
import {useStore} from './store';
import {clearHistory, undoLast, useToasts} from './toast';
import {wrapUpWeek} from './wrap_up';

const WEEK = '2026-11-09';
const NEXT = '2026-11-16';

const all = () => useStore.getState().data.allocations;

describe('wrapUpWeek', () => {
  let item: string;
  beforeEach(() => {
    vi.stubGlobal('window', {setTimeout: () => 0});
    const s = useStore.getState();
    s.replaceAll(emptyData());
    useToasts.setState({toasts: []});
    clearHistory();
    const p = s.addProject(s.addArea('University'), 'OS');
    [item] = s.addItems(p, [{title: 'Lab 4 report', estimateHours: 9}]);
  });

  it('sends each leftover where it’s chosen to go, in one undo step', () => {
    const s = useStore.getState();
    s.addPick(item, NEXT, 1);
    s.addAllocation(item, '2026-11-10', 2, '10:00');
    s.addAllocation(item, '2026-11-12', 3);
    s.addPick(item, WEEK, 1.5);
    const before = all();
    const [, timed, untimed, pick] = before;
    wrapUpWeek(WEEK, NEXT, [
      {alloc: timed, to: 'next', hours: 2},
      {alloc: untimed, to: 'backlog', hours: 3},
      {alloc: pick, to: 'done', hours: 1},
    ]);
    // It joins what was picked for that week already.
    expect(all()).toMatchObject([
      {date: '2026-11-22', plannedHours: 3, forWeek: true},
      {date: '2026-11-15', done: true, actualHours: 1, forWeek: undefined},
    ]);
    expect(all().map(isPick)).toEqual([true, false]);
    expect(backlogItems(useStore.getState().data, '2026-11-15')).toMatchObject([
      {remaining: 8},
    ]);
    expect(useToasts.getState().toasts).toHaveLength(1);
    undoLast();
    expect(all()).toEqual(before);
  });
});
