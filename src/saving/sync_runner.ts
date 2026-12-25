/**
 * @fileoverview Running an app's Drive sync (drive_sync.ts), for any app in
 * this repository: one sync at a time, again when asked meanwhile, edits
 * made during a sync merged in, and the status in the app's store. Plus
 * when to sync (syncTriggers).
 */

import type {StoreApi} from 'zustand';
import {
  SYNC_AFTER_EDIT_MS,
  SYNC_ON_RETURN_MIN_MS,
  SYNC_POLL_MS,
} from '../config';
import type {DriveFile} from '../google/drive_files';
import {GoogleApiError} from '../google/errors';
import {
  syncOnce,
  type FirstSyncChoice,
  type Remote,
  type SyncModel,
} from './drive_sync';
import type {SyncBase} from './local_store';
import type {Conflict} from './merge3';

/** `C`: what the "choose" status says about Drive's data. */
export type SyncStatus<C> =
  | {kind: 'off'}
  | {kind: 'idle'}
  | {kind: 'syncing'}
  /** No Google token with Drive access: sign in (again) to sync. */
  | {kind: 'signed-out'}
  | {kind: 'offline'}
  | {kind: 'error'; message: string; help?: string}
  /** First sync (or a new file), and Drive has different data: the user decides. */
  | {kind: 'choose'; drive: C};

export interface SyncState<C> {
  status: SyncStatus<C>;
  /** When the last sync finished (ms). */
  lastSynced?: number;
  /** The Drive file it synced with. */
  fileId?: string;
}

/** The app being synced; the same on every device. */
export interface SyncApp<T, C> {
  model: SyncModel<T>;
  /** Where the status goes, for the app's UI. */
  store: StoreApi<SyncState<C>>;
  /**
   * What the "choose" status shows of Drive's different data. Without it a
   * first sync never asks: it merges both.
   */
  describeDrive?(remote: T, file: DriveFile): C;
}

/** The device's side: its Drive, its storage and its data. */
export interface SyncDeps<T> {
  remote: Remote;
  getData(): T;
  setData(data: T): void;
  /** Whether there is a Google token with Drive access. */
  canSync(): boolean;
  loadBase(): Promise<SyncBase<T> | null>;
  /** Saves the data and the base together, so neither is ever stored without the other. */
  saveSynced(data: T, base: SyncBase<T>): Promise<void>;
  clearBase(): Promise<void>;
  /** Some values were changed differently on both sides; this device's were kept. */
  onConflicts?(conflicts: Conflict[]): void;
}

/**
 * Runs syncs one at a time. A sync requested while one is running runs
 * again right after it, so the latest edits always get uploaded.
 */
export class SyncRunner<T, C = never> {
  private running: Promise<void> | null = null;
  private again = false;
  private base: SyncBase<T> | null | undefined;
  /** The data the last sync put into the store, until the store changes. */
  private applied?: T;

  constructor(
    private readonly app: SyncApp<T, C>,
    private readonly deps: SyncDeps<T>,
  ) {}

  /**
   * Whether a change of the store's data is the sync's own result rather
   * than an edit to upload. Asked for every change, so only the change the
   * sync made counts: an undo back to the same data later is an edit.
   */
  isOwnChange(data: T): boolean {
    const own = data === this.applied;
    this.applied = undefined;
    return own;
  }

  sync(choice?: FirstSyncChoice): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop(choice).finally(() => (this.running = null));
    return this.running;
  }

  /** Turns sync off on this device; turning it on again starts afresh. */
  async stop() {
    await this.running;
    this.base = null;
    await this.deps.clearBase();
    this.app.store.setState({
      status: {kind: 'off'},
      lastSynced: undefined,
      fileId: undefined,
    });
  }

  private async loop(choice?: FirstSyncChoice) {
    do {
      this.again = false;
      if (!(await this.once(choice))) return;
      choice = undefined;
    } while (this.again);
  }

  /** One sync; false when there's no point trying again right away. */
  private async once(choice?: FirstSyncChoice): Promise<boolean> {
    const {deps} = this;
    const {model, store, describeDrive} = this.app;
    const {status} = store.getState();
    // Waiting for the user to choose; automatic syncs would only ask again.
    if (status.kind === 'choose' && !choice) return false;
    if (!deps.canSync()) {
      store.setState({status: {kind: 'signed-out'}});
      return false;
    }
    store.setState({status: {kind: 'syncing'}});
    try {
      this.base ??= await deps.loadBase();
      const local = deps.getData();
      const res = await syncOnce(
        model,
        local,
        this.base,
        deps.remote,
        choice ?? (describeDrive ? undefined : 'merge'),
      );
      if (res.kind === 'choose') {
        store.setState({
          status: {kind: 'choose', drive: describeDrive!(res.remote, res.file)},
        });
        return false;
      }
      // Edits made while the sync was running are merged in as this device's.
      const now = deps.getData();
      const late = now === local ? null : model.merge(local, now, res.data);
      const result = late ? late.data : res.data;
      // Undo needs the very object it left behind, so it's kept unless
      // something changed.
      const data = model.same(result, now) ? now : result;
      if (data !== now) {
        this.applied = data;
        deps.setData(data);
      }
      await deps.saveSynced(data, res.base);
      this.base = res.base;
      if (late) this.again = true; // upload those edits
      const conflicts = [...res.conflicts, ...(late?.conflicts ?? [])];
      if (conflicts.length) deps.onConflicts?.(conflicts);
      store.setState({
        status: {kind: 'idle'},
        lastSynced: Date.now(),
        fileId: res.base.fileId,
      });
      return true;
    } catch (e) {
      store.setState({status: statusOf(e)});
      return false;
    }
  }
}

function statusOf<C>(e: unknown): SyncStatus<C> {
  if (e instanceof GoogleApiError) {
    if (e.kind === 'expired') return {kind: 'signed-out'};
    if (e.kind === 'offline') return {kind: 'offline'};
    return {kind: 'error', message: e.message, help: e.help};
  }
  return {kind: 'error', message: String((e as Error)?.message ?? e)};
}

/**
 * When to sync while sync is on: a moment after an edit, when coming back
 * to the tab or back online, and every few minutes. Returns the function
 * that syncs now, for the app's own triggers (sync turned on, a sign-in).
 */
export function syncTriggers<T>(options: {
  runner: {sync(): unknown; isOwnChange(data: T): boolean};
  /** Whether sync is on on this device. */
  on(): boolean;
  /** Calls `listener` with the data after each change of it. */
  subscribeData(listener: (data: T) => void): void;
}): () => void {
  const {runner, on, subscribeData} = options;
  let lastSync = 0;
  const sync = () => {
    if (!on()) return;
    lastSync = Date.now();
    void runner.sync();
  };

  let editTimer: number | undefined;
  subscribeData(data => {
    // The sync's own result isn't an edit.
    if (runner.isOwnChange(data) || !on()) return;
    window.clearTimeout(editTimer);
    editTimer = window.setTimeout(sync, SYNC_AFTER_EDIT_MS);
  });

  const onReturn = () => {
    if (
      document.visibilityState === 'visible' &&
      Date.now() - lastSync > SYNC_ON_RETURN_MIN_MS
    )
      sync();
  };
  document.addEventListener('visibilitychange', onReturn);
  window.addEventListener('focus', onReturn);
  window.addEventListener('online', sync);
  window.setInterval(() => {
    if (document.visibilityState === 'visible') sync();
  }, SYNC_POLL_MS);
  return sync;
}
