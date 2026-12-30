import {describe, expect, it} from 'vitest';
import {createStore} from 'zustand/vanilla';
import {GoogleApiError} from '../google/errors';
import {FakeDrive} from '../sync/fake_drive';
import type {SyncModel} from './drive_sync';
import type {SyncBase} from './local_store';
import {SyncRunner, type SyncState} from './sync_runner';

/** An app whose data is a set of names, merged by union. */
const NAMES: SyncModel<string[]> = {
  encode: d => new TextEncoder().encode(JSON.stringify(d)),
  read: b => JSON.parse(new TextDecoder().decode(b)),
  readable: d => JSON.stringify(d),
  merge: (_base, a, b) => ({
    data: [...new Set([...a, ...b])].sort(),
    conflicts: [],
  }),
  same: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  isBlank: d => !d.length,
  empty: () => [],
};

function device(drive: FakeDrive, data: string[], ask: boolean) {
  const state = {data, base: null as SyncBase<string[]> | null};
  const store = createStore<SyncState<number>>()(() => ({
    status: {kind: 'off'},
  }));
  const runner = new SyncRunner<string[], number>(
    {
      model: NAMES,
      store,
      describeDrive: ask ? remote => remote.length : undefined,
    },
    {
      remote: drive,
      getData: () => state.data,
      setData: d => (state.data = d),
      canSync: () => true,
      loadBase: async () => state.base,
      saveSynced: async (d, base) => {
        state.data = d;
        state.base = base;
      },
      clearBase: async () => {
        state.base = null;
      },
    },
  );
  return {state, store, runner};
}

describe('the shared sync runner', () => {
  it('merges a first sync with different data, unless the app asks', async () => {
    const drive = new FakeDrive();
    await device(drive, ['a'], false).runner.sync();
    const merging = device(drive, ['b'], false);
    await merging.runner.sync();
    expect(merging.state.data).toEqual(['a', 'b']);
    expect(merging.store.getState().status).toEqual({kind: 'idle'});

    const asking = device(drive, ['c'], true);
    await asking.runner.sync();
    expect(asking.store.getState().status).toEqual({kind: 'choose', drive: 2});
    expect(asking.state.data).toEqual(['c']);
  });

  it('syncs after a sign-in that came while an old sync was failing', async () => {
    const drive = new FakeDrive();
    const {runner, store} = device(drive, ['a'], false);
    await runner.sync();
    // The session ends while a request is open; signing in asks for a sync.
    const listFiles = drive.listFiles.bind(drive);
    let refuse = () => {};
    drive.listFiles = () =>
      new Promise((_, reject) => {
        refuse = () => reject(new GoogleApiError('expired', 'expired'));
      });
    const old = runner.sync();
    await Promise.resolve();
    drive.listFiles = listFiles;
    void runner.sync();
    refuse();
    await old;
    expect(store.getState().status).toEqual({kind: 'idle'});
  });
});
