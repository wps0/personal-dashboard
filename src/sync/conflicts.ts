import {EVENT_COLORS} from '../event_colors';
import {
  CAL_VIEW_OPTIONS,
  fmtDuration,
  kindName,
  PROGRESS_OPTIONS,
} from '../format';
import * as pb from '../gen/dashboard/data_pb';
import type {CapacityRule} from '../model/capacity';
import {
  formatDateTime,
  formatMedium,
  isISODate,
  monthName,
  shortDate,
} from '../model/dates';
import {
  describeRecurrence,
  weekdayName,
  type Recurrence,
} from '../model/recurrence';
import {statusLabel} from '../model/selectors';
import {showEnd} from '../model/time';
import type {AppData, ItemGroup, ItemKind, ItemStatus} from '../model/types';
import {same, withoutOrphans, type Conflict} from './merge';

export type Side = 'local' | 'remote';

/** Which side's value the merge kept: this device's, unless it had deleted it. */
export function keptSide(c: Conflict): Side {
  return c.local === undefined ? 'remote' : 'local';
}

/** A conflict in words, for the review list. */
export interface ConflictView {
  /** The record it's in, e.g. 'Task "Lecture 5"'. */
  what: string;
  /** The field, e.g. 'due date'; empty when the whole record conflicts. */
  field: string;
  local: string;
  remote: string;
}

const FIELDS: Record<string, string> = {
  title: 'title',
  name: 'name',
  notes: 'notes',
  status: 'status',
  kind: 'kind',
  dueDate: 'due date',
  startDate: 'start date',
  heldOn: 'held on',
  estimateHours: 'estimate',
  plannedHours: 'planned hours',
  actualHours: 'actual hours',
  done: 'done',
  date: 'date',
  start: 'start',
  end: 'end',
  hours: 'hours',
  allDay: 'all day',
  color: 'colour',
  overviewDoc: 'description',
  progressMode: 'progress mode',
  manualProgress: 'progress',
  archived: 'archived',
  coursePattern: 'course pattern',
  projectId: 'project',
  areaId: 'area',
  itemId: 'task',
  groupId: 'group',
  importGroupId: 'import group',
  recurrence: 'repeat',
  skippedDates: 'skipped dates',
  seriesId: 'repeating event',
  seriesDate: 'date in the repeating event',
  collapsed: 'folded',
  ungroupedCollapsed: '“No group” folded',
  text: 'text',
  workTarget: 'weekly work target',
  weekWorkTargets: 'week’s work target',
  workLabel: 'work label',
  googleTasks: 'Google Tasks',
  weekStart: 'week starts on',
  defaultEventMinutes: 'default event length',
  defaultCalendarView: 'default calendar view',
  capacityRules: 'capacity',
  dayCapacity: 'capacity',
  delta: 'adjustment',
  override: 'fixed value',
  usos: 'USOS',
  source: 'classes from',
  unit: 'every',
  interval: 'interval',
  until: 'until',
  note: 'note',
  editedAt: 'edited',
};

const hours = (v: unknown) => fmtDuration(v as number);
const date = (v: unknown) =>
  isISODate(v as string) ? formatMedium(v as string) : (v as string);
/** Hours added or taken away: "+2h", "−1h 30m", "±0h". */
const change = (v: unknown) => {
  const h = v as number;
  return `${h > 0 ? '+' : h < 0 ? '−' : '±'}${fmtDuration(Math.abs(h))}`;
};
const labelOf = (options: {value: unknown; label: string}[]) => (v: unknown) =>
  options.find(o => o.value === v)?.label ?? 'Not set';

/** A record's name by its id; `kind` for one deleted since. */
function nameOf(
  list: ({id: string} & ({name: string} | {title: string}))[],
  id: unknown,
  kind: string,
): string {
  const r = list.find(x => x.id === id);
  if (!r) return `A deleted ${kind}`;
  return 'name' in r ? r.name : r.title;
}

/** How a field's value reads, where it isn't as stored; some differ by section. */
const WORDS: Record<
  string,
  (v: unknown, data: AppData, record?: Rec) => string
> = {
  status: v => statusLabel(v as ItemStatus),
  'items.kind': v => kindName(v as ItemKind),
  'events.kind': v => (v === pb.EventKind.RESERVED ? 'Reserved time' : 'Event'),
  'events.color': v => EVENT_COLORS.find(c => c.color === v)?.name ?? 'Default',
  projectId: (v, d) => nameOf(d.projects, v, 'project'),
  areaId: (v, d) => nameOf(d.areas, v, 'area'),
  itemId: (v, d) => nameOf(d.items, v, 'task'),
  seriesId: (v, d) => nameOf(d.events, v, 'event'),
  date,
  dueDate: date,
  startDate: date,
  heldOn: date,
  seriesDate: date,
  until: date,
  end: v => showEnd(v as string),
  editedAt: v => formatDateTime(new Date(v as string)),
  estimateHours: hours,
  plannedHours: hours,
  actualHours: hours,
  hours,
  workTarget: hours,
  weekWorkTargets: hours,
  override: hours,
  delta: change,
  defaultEventMinutes: v => fmtDuration((v as number) / 60),
  manualProgress: v => `${v as number}%`,
  progressMode: labelOf(PROGRESS_OPTIONS),
  defaultCalendarView: labelOf(CAL_VIEW_OPTIONS),
  weekStart: v => weekdayName((v as pb.Weekday) || pb.Weekday.SUNDAY),
  unit: v => (v === pb.RecurrenceUnit.WEEK ? 'Weeks' : 'Days'),
  recurrence: (v, _, event) =>
    event
      ? describeRecurrence(v as Recurrence, event.date as string)
      : 'Edited',
  capacityRules: v => {
    const rule = (v as CapacityRule[]).at(-1);
    if (!rule) return 'Not set';
    const from = rule.from > '0000-01-01' ? ` from ${date(rule.from)}` : '';
    return `${change(rule.adjustment)} a day${from}`;
  },
  source: v =>
    (v as {case?: string}).case === 'icalUrl'
      ? 'An iCal link'
      : 'Google Calendar',
};

/** The words for `path`'s value: its field's, or those of the field it's in. */
function wordsFor(section: string, path: string[]) {
  for (const f of [...path].reverse()) {
    const words = WORDS[`${section}.${f}`] ?? WORDS[f];
    if (words) return words;
  }
  return undefined;
}

interface Rec {
  id: string;
  [k: string]: unknown;
}

/** Describes a conflict using the current data for names. */
export function describe(c: Conflict, data: AppData): ConflictView {
  const [section, id, ...rest] = c.path;
  const find = (list: {id: string}[]): Rec | undefined =>
    (list.find(x => x.id === id) as Rec | undefined) ??
    [c.local, c.remote].find(
      (v): v is Rec => !!v && typeof v === 'object' && (v as Rec).id === id,
    );
  const label = (r: Rec | undefined, key: string) =>
    r && typeof r[key] === 'string' && r[key] ? `“${r[key] as string}”` : '';
  let what: string;
  let fieldPath = rest;
  // Values that are ids, in words.
  let named: ((v: unknown) => string) | undefined;
  switch (section) {
    case 'areas':
      what = `Area ${label(find(data.areas), 'name')}`;
      break;
    case 'projects': {
      what = `Project ${label(find(data.projects), 'name')}`;
      if (rest[0] === 'log') {
        what += ' · log entry';
        fieldPath = rest.slice(2);
      }
      if (rest[0] === 'groups') {
        const groups = data.projects.find(p => p.id === id)?.groups ?? [];
        const group = [...groups, c.local, c.remote].find(
          (v): v is Rec =>
            !!v && typeof v === 'object' && (v as Rec).id === rest[1],
        );
        what += ` · group ${label(group, 'name')}`;
        fieldPath = rest.slice(2);
      }
      if (rest.length === 1 && rest[0] === 'importGroupId')
        named = groupName(data.projects.find(p => p.id === id)?.groups ?? []);
      break;
    }
    case 'items': {
      const item = find(data.items);
      what = `Task ${label(item, 'title')}`;
      if (rest.length === 1 && rest[0] === 'groupId') {
        named = groupName(
          data.projects.find(p => p.id === item?.projectId)?.groups ?? [],
        );
      }
      break;
    }
    case 'allocations': {
      const a = find(data.allocations);
      const item = data.items.find(i => i.id === a?.itemId);
      what = `Session${a?.date ? ` on ${shortDate(a.date as string)}` : ''}${item ? ` of “${item.title}”` : ''}`;
      break;
    }
    case 'events':
      what = `Event ${label(find(data.events), 'title')}`;
      break;
    case 'workLog': {
      const w = find(data.workLog);
      what = `Work log${w?.date ? ` on ${shortDate(w.date as string)}` : ''}${w?.start ? `, ${w.start as string} – ${showEnd(w.end as string)}` : typeof w?.hours === 'number' ? `, ${fmtDuration(w.hours)}` : ''}`;
      break;
    }
    case 'dayNotes':
      what = `Note for ${id ? shortDate(id) : 'a day'}`;
      fieldPath = [];
      break;
    case 'monthNotes':
      what = `Note for ${id ? monthName(id) : 'a month'}`;
      fieldPath = [];
      break;
    case 'settings':
      what = 'Settings';
      fieldPath = c.path.slice(1);
      break;
    default:
      what = c.path.join(' › ') || 'All data';
      fieldPath = [];
  }
  const record = fieldPath.length === 0;
  const words = wordsFor(section, fieldPath);
  const event = section === 'events' ? find(data.events) : undefined;
  const say = (v: unknown) => {
    if (named) return named(v);
    if (v === undefined || !words) return show(v, record);
    return show(words(v, data, event), record);
  };
  return {
    what: what.trim(),
    field: fieldPath
      .map(f => FIELDS[f] ?? (isISODate(f) ? shortDate(f) : f))
      .join(' › '),
    local: say(c.local),
    remote: say(c.remote),
  };
}

/** A group id as its name among `groups`. */
function groupName(groups: ItemGroup[]) {
  return (v: unknown) =>
    v === undefined
      ? 'No group'
      : (groups.find(g => g.id === v)?.name ?? 'A deleted group');
}

/** A value as short text: a whole record shows as edited or deleted. */
function show(v: unknown, record: boolean): string {
  if (v === undefined) return record ? 'Deleted' : 'Empty';
  if (typeof v === 'object') return 'Edited';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string') {
    const s = v.replace(/\s+/g, ' ').trim();
    if (!s) return 'Empty';
    return s.length > 120 ? `${s.slice(0, 119)}…` : s;
  }
  return String(v);
}

/**
 * Applies the chosen side of each conflict. A choice equal to what the merge
 * kept changes nothing. A value edited since the sync is left alone (counted
 * in `skipped`), so resolving never overwrites a newer edit. Deleting a
 * record also deletes what belongs to it, as deleting it in the app would.
 */
export function applyChoices(
  data: AppData,
  choices: {conflict: Conflict; side: Side}[],
): {data: AppData; skipped: number} {
  let out: unknown = data;
  let skipped = 0;
  for (const {conflict: c, side} of choices) {
    const kept = c[keptSide(c)];
    if (side === keptSide(c)) continue;
    if (!same(getAt(out, c.path), kept)) {
      skipped++;
      continue;
    }
    out = setAt(out, c.path, c[side]);
  }
  return {data: withoutOrphans(out as AppData, [data]), skipped};
}

function isRecords(v: unknown): v is Rec[] {
  return (
    Array.isArray(v) &&
    v.every(x => !!x && typeof x === 'object' && typeof x.id === 'string')
  );
}

function getAt(v: unknown, path: string[]): unknown {
  let cur = v;
  for (const key of path) {
    if (isRecords(cur)) cur = cur.find(x => x.id === key);
    else if (cur && typeof cur === 'object')
      cur = (cur as Record<string, unknown>)[key];
    else return undefined;
  }
  return cur;
}

/** A copy of `v` with the value at `path` replaced (removed when undefined). */
function setAt(v: unknown, path: string[], value: unknown): unknown {
  if (!path.length) return value;
  const [key, ...rest] = path;
  if (isRecords(v)) {
    const i = v.findIndex(x => x.id === key);
    const next = setAt(i < 0 ? undefined : v[i], rest, value);
    if (i < 0) return next === undefined ? v : [...v, next];
    return next === undefined
      ? v.filter((_, j) => j !== i)
      : v.map((x, j) => (j === i ? next : x));
  }
  const obj = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const next = setAt(obj[key], rest, value);
  const copy = {...obj};
  if (next === undefined) delete copy[key];
  else copy[key] = next;
  return copy;
}
