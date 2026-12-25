import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {holdBack, href, navigate, parse, type Route} from './router';

describe('routes', () => {
  it('round-trip through the address', () => {
    const routes: Route[] = [
      {name: 'today'},
      {name: 'progress'},
      {name: 'history'},
      {name: 'settings'},
      {name: 'place', id: 'a-b/c'},
      {name: 'session'},
      {name: 'summary', id: 's1'},
    ];
    for (const r of routes) expect(parse(href(r))).toEqual(r);
  });

  it('show Today for an empty or unknown address', () => {
    expect(parse('')).toEqual({name: 'today'});
    expect(parse('#/nowhere')).toEqual({name: 'today'});
  });
});

describe('an open sheet', () => {
  /** The history's steps and where in it we are, as a browser keeps them. */
  let steps: {hash: string; state: unknown}[];
  let at: number;
  const moved = () => window.dispatchEvent(new Event('popstate'));
  const add = (hash: string, state: unknown) => {
    steps = [...steps.slice(0, at + 1), {hash, state}];
    at++;
  };
  /** Going back takes a moment. */
  const back = () =>
    new Promise<void>(done =>
      setTimeout(() => {
        at--;
        moved();
        done();
      }),
    );
  const settled = () => new Promise(done => setTimeout(done, 5));

  beforeEach(() => {
    steps = [
      {hash: '#/history', state: null},
      {hash: '#/summary/s1', state: null},
    ];
    at = 1;
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('history', {
      get state() {
        return steps[at].state;
      },
      pushState: (state: unknown) => add(steps[at].hash, state),
      back,
    });
    vi.stubGlobal('location', {
      set hash(hash: string) {
        add(hash, null);
        moved();
      },
      replace(hash: string) {
        steps[at] = {hash, state: null};
        moved();
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('closes on back, and the screen stays', async () => {
    const onBack = vi.fn(() => close());
    const close = holdBack(onBack);
    await back();
    await settled();
    expect(onBack).toHaveBeenCalledOnce();
    expect(at).toBe(1);
  });

  it('closed in another way, leaves no step behind', async () => {
    const onBack = vi.fn();
    holdBack(onBack)();
    await settled();
    expect(at).toBe(1);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('opened twice at once, as in strict mode, has one step', async () => {
    holdBack(() => {})();
    const close = holdBack(() => close());
    await settled();
    expect(at).toBe(2);
    await back();
    await settled();
    expect(at).toBe(1);
  });

  it('opened as another’s step goes, still closes on back', async () => {
    holdBack(() => {})();
    await Promise.resolve();
    const onBack = vi.fn(() => close());
    const close = holdBack(onBack);
    await settled();
    expect(onBack).not.toHaveBeenCalled();
    expect(at).toBe(2);
    await back();
    await settled();
    expect(onBack).toHaveBeenCalledOnce();
    expect(at).toBe(1);
  });

  it('that goes to a screen gives it its step', async () => {
    const close = holdBack(() => {});
    navigate({name: 'summary', id: 's2'});
    close();
    await settled();
    expect(steps.map(s => s.hash)).toEqual([
      '#/history',
      '#/summary/s1',
      '#/summary/s2',
    ]);
    expect(at).toBe(2);
  });
});
