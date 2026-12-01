/**
 * @fileoverview The dashboard's sync runner: the shared one
 * (saving/sync_runner.ts) with the dashboard's data model and its status
 * store, whose "choose" state counts Drive's projects and tasks.
 */

import {create} from 'zustand';
import type {AppData} from '../model/types';
import {
  SyncRunner as Runner,
  type SyncDeps as Deps,
  type SyncState,
  type SyncStatus as Status,
} from '../saving/sync_runner';
import {SYNC_MODEL} from './sync';

/** What the first-sync question shows of Drive's data. */
export interface DriveSummary {
  projects: number;
  items: number;
  modifiedTime: string;
}

export type SyncStatus = Status<DriveSummary>;

/** Sync status for the UI. */
export const useSync = create<SyncState<DriveSummary>>()(() => ({
  status: {kind: 'off'},
}));

export type SyncDeps = Deps<AppData>;

export class SyncRunner extends Runner<AppData, DriveSummary> {
  constructor(deps: SyncDeps) {
    super(
      {
        model: SYNC_MODEL,
        store: useSync,
        describeDrive: (remote, file) => ({
          projects: remote.projects.length,
          items: remote.items.length,
          modifiedTime: file.modifiedTime,
        }),
      },
      deps,
    );
  }
}
