/**
 * @fileoverview The climbing log's Drive sync, while it's on (Settings): the
 * shared runner (saving/sync_runner.ts) with the log's data and files.
 * Unlike the dashboard, a first sync with different data on Drive merges
 * both: climbs have their own ids, so nothing is lost or doubled.
 */

import {create} from 'zustand';
import type {LocalStore} from '../saving/local_store';
import {SyncRunner, syncTriggers, type SyncState} from '../saving/sync_runner';
import {climbDrive} from './drive';
import {hasToken, useDrive} from './google';
import type {ClimbData} from './model/data';
import {setNotice, syncedData, useClimb} from './store';
import {CLIMB_SYNC_MODEL} from './sync_model';

export const useClimbSync = create<SyncState<never>>()(() => ({
  status: {kind: 'off'},
}));

let runner: SyncRunner<ClimbData> | undefined;

/** Syncs now, if sync is on. */
export function syncNow(): Promise<void> {
  if (!useDrive.getState().on || !runner) return Promise.resolve();
  return runner.sync();
}

export function setUpClimbSync(storage: LocalStore<ClimbData>) {
  const r = new SyncRunner<ClimbData>(
    {model: CLIMB_SYNC_MODEL, store: useClimbSync},
    {
      remote: climbDrive,
      getData: () => useClimb.getState().data,
      setData: syncedData,
      canSync: hasToken,
      loadBase: () => storage.loadSyncBase(),
      saveSynced: (data, base) => storage.saveSynced(data, base),
      clearBase: () => storage.clearSyncBase(),
      onConflicts: conflicts => {
        const n = conflicts.length;
        setNotice(
          `Synced with Google Drive. ${n === 1 ? 'One value was' : `${n} values were`} changed on another device too; this device’s ${n === 1 ? 'was' : 'were'} kept.`,
        );
      },
    },
  );
  runner = r;
  const on = () => useDrive.getState().on;
  const sync = syncTriggers({
    runner: r,
    on,
    subscribeData: listener =>
      useClimb.subscribe((s, prev) => {
        if (s.data !== prev.data) listener(s.data);
      }),
  });
  useDrive.subscribe((s, prev) => {
    if (s.on !== prev.on) {
      if (s.on) sync();
      else void r.stop();
    } else if (s.token !== prev.token && s.token) sync();
  });
  if (on()) sync();
}
