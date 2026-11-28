/** @fileoverview How the log's data is stored, merged and compared, for its Drive sync. */

import type {SyncModel} from '../saving/drive_sync';
import type {ClimbData} from './model/data';
import {emptyData, isBlank, mergeClimbData, same} from './model/merge';
import {codec, readStored} from './storage';

export const CLIMB_SYNC_MODEL: SyncModel<ClimbData> = {
  encode: codec.encode,
  read: readStored,
  readable: codec.toReadableJson,
  merge: mergeClimbData,
  same,
  isBlank,
  empty: emptyData,
};
