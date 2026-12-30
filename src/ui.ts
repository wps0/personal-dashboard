import {create} from 'zustand';
import {todayISO} from './model/dates';
import {timesFrom, type EventPiece} from './model/pieces';
import type {Recurrence} from './model/recurrence';
import {EventColor, type ISODate, type ItemKind} from './model/types';
import {useStore} from './store';

interface DraftModeInfo {
  /** Its tab in the create card. */
  label: string;
  /** It can be all day; otherwise it always has a time. */
  allDay: boolean;
  /** It can repeat. */
  repeats: boolean;
  /** It can end after midnight. */
  overnight: boolean;
}

/**
 * What the calendar's create card makes, in the order of its tabs. A new
 * kind is a row here, and its case where the card saves.
 */
export const DRAFT_MODES = {
  event: {label: 'Event', allDay: true, repeats: true, overnight: true},
  // Time planned for an existing task.
  block: {
    label: 'Time block',
    allDay: false,
    repeats: false,
    overnight: false,
  },
  // A new task, planned on the draft's date (at its time, or untimed if all
  // day), without a due date.
  task: {label: 'Task', allDay: true, repeats: false, overnight: false},
  // Reserved time, labelled by the title.
  reserved: {
    label: 'Reserved',
    allDay: false,
    repeats: true,
    overnight: true,
  },
} as const satisfies Record<string, DraftModeInfo>;

export type DraftMode = keyof typeof DRAFT_MODES;

/**
 * Something being created on the calendar (see DRAFT_MODES): shown as a
 * ghost block with a floating editor.
 */
export interface Draft {
  mode: DraftMode;
  date: ISODate;
  start: string;
  end: string;
  allDay: boolean;
  title: string;
  notes: string;
  color: EventColor;
  /** The task to plan, in 'block' mode. */
  itemId?: string;
  /** The new task's project and kind, in 'task' mode. */
  projectId?: string;
  itemKind?: ItemKind;
  /** How the event repeats; unset: it happens once. */
  recurrence?: Recurrence;
}

const HIDDEN_KEY = 'personal-dashboard/hidden-calendars';
const PLAN_HIDDEN_KEY = 'personal-dashboard/plan-hidden-areas';
const ALL_DAY_KEY = 'personal-dashboard/all-day-collapsed';
const GROUPS_KEY = 'personal-dashboard/collapsed-groups';
const DESCRIPTION_KEY = 'personal-dashboard/description-collapsed';
const ROLLOVER_KEY = 'personal-dashboard/week-rollover';
const WEEK_HOURS_KEY = 'personal-dashboard/week-hours';

function loadList(key: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]');
  } catch {
    return [];
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not persisted; fine.
  }
}

/** Transient UI state that is not part of the synced data. */
interface UiState {
  /** Item shown in the task overlay. */
  openItemId: string | null;
  /** Existing event whose card is open. */
  openEventId: string | null;
  /** Its card is beside its part after midnight, which was clicked. */
  openTail: boolean;
  /**
   * The open event's card is being edited. Cards open read-only, like Google
   * Calendar's; ✎ makes them editable. Kept here, not in the card, so that a
   * change that moves the card (a repeating event's occurrence getting an id
   * of its own) stays in editing.
   */
  editingEvent: boolean;
  /** Google event (piece key) whose read-only card is open. */
  openGoogleKey: string | null;
  draft: Draft | null;
  /** Calendar layers switched off in the sidebar: 'events' or an area id. Per device. */
  hidden: string[];
  /** Areas left out of the long-term plan's hours. Per device. */
  planHidden: string[];
  /** The calendar's all-day row shows only a couple of items per day. Per device. */
  allDayCollapsed: boolean;
  /** The project description above the items is collapsed (narrow panels). Per device. */
  descriptionCollapsed: boolean;
  /** The week journal shows next week's day in place of each past day. Per device. */
  weekRollover: boolean;
  /** The Week page shows its days by the hour. Per device. */
  weekHours: boolean;
  /** Dialogs: shortcut help, go-to-date, reviewing new USOS classes, importing a curriculum, tasks from a prompt, or reviewing sync conflicts. */
  dialog:
    'help' | 'goto' | 'usos' | 'curriculum' | 'prompt' | 'conflicts' | null;
  setDialog(d: UiState['dialog']): void;
  /** The timer's card, under its button in the header. */
  timerCard: boolean;
  setTimerCard(open: boolean): void;
  /** The project whose USOS classes are under review; all projects if null. */
  usosProjectId: string | null;
  reviewUsos(projectId?: string): void;
  /** The project a curriculum is being imported into. */
  curriculumProjectId: string | null;
  importCurriculum(projectId: string): void;
  /** The project tasks from a prompt go into. */
  promptProjectId: string | null;
  tasksFromPrompt(projectId: string): void;
  openItem(id: string | null): void;
  /** Opens an event's card, read-only unless `editing`. */
  openEvent(id: string | null, editing?: boolean): void;
  /** Opens the card of an event on the time grid, beside the piece clicked. */
  openPiece(piece: Pick<EventPiece, 'key' | 'tail'>): void;
  openGoogle(key: string | null): void;
  setDraft(d: Draft | null): void;
  patchDraft(p: Partial<Draft>): void;
  toggleHidden(key: string): void;
  togglePlanArea(areaId: string): void;
  setAllDayCollapsed(collapsed: boolean): void;
  setDescriptionCollapsed(collapsed: boolean): void;
  setWeekRollover(on: boolean): void;
  setWeekHours(on: boolean): void;
}

/**
 * Events whose key changed while their card was open (an occurrence becoming
 * an event of its own), with the key they were first shown as.
 */
const firstKeys = new Map<string, string>();

/**
 * The React key of an event's block: it stays when a change in the event's
 * card gives it a new key, so the card stays too, with what's being typed.
 */
export function blockKey(eventKey: string): string {
  return firstKeys.get(eventKey) ?? eventKey;
}

/** Keeps the card being edited open on its event, shown as `to` from now on. */
export function followEvent(from: string, to: string) {
  if (from === to) return;
  firstKeys.set(to, blockKey(from));
  useUi.getState().openEvent(to, true);
}

export const useUi = create<UiState>()((set, get) => ({
  openItemId: null,
  openEventId: null,
  openTail: false,
  editingEvent: false,
  timerCard: false,
  setTimerCard: timerCard => set({timerCard}),
  openGoogleKey: null,
  draft: null,
  hidden: loadList(HIDDEN_KEY),
  planHidden: loadList(PLAN_HIDDEN_KEY),
  descriptionCollapsed: (() => {
    try {
      return localStorage.getItem(DESCRIPTION_KEY) === 'true';
    } catch {
      return false;
    }
  })(),
  allDayCollapsed: (() => {
    try {
      return localStorage.getItem(ALL_DAY_KEY) === 'true';
    } catch {
      return false;
    }
  })(),
  weekRollover: (() => {
    try {
      return localStorage.getItem(ROLLOVER_KEY) === 'true';
    } catch {
      return false;
    }
  })(),
  weekHours: (() => {
    try {
      return localStorage.getItem(WEEK_HOURS_KEY) === 'true';
    } catch {
      return false;
    }
  })(),
  dialog: null,
  setDialog: dialog => set({dialog}),
  usosProjectId: null,
  reviewUsos: projectId =>
    set({dialog: 'usos', usosProjectId: projectId ?? null}),
  curriculumProjectId: null,
  importCurriculum: projectId =>
    set({dialog: 'curriculum', curriculumProjectId: projectId}),
  promptProjectId: null,
  tasksFromPrompt: projectId =>
    set({dialog: 'prompt', promptProjectId: projectId}),
  openItem: id =>
    set({openItemId: id, openEventId: null, openGoogleKey: null, draft: null}),
  openEvent: (id, editing = false) =>
    set({
      openEventId: id,
      editingEvent: !!id && editing,
      openItemId: null,
      openGoogleKey: null,
      draft: null,
    }),
  openPiece: ({key, tail}) => {
    get().openEvent(key);
    set({openTail: tail});
  },
  openGoogle: key =>
    set({openGoogleKey: key, openEventId: null, openItemId: null, draft: null}),
  setDraft: draft =>
    set({draft, openEventId: null, openItemId: null, openGoogleKey: null}),
  patchDraft: p => {
    const d = get().draft;
    if (d) set({draft: {...d, ...p}});
  },
  toggleHidden: key => {
    const hidden = get().hidden.includes(key)
      ? get().hidden.filter(k => k !== key)
      : [...get().hidden, key];
    set({hidden});
    save(HIDDEN_KEY, hidden);
  },
  togglePlanArea: areaId => {
    const planHidden = get().planHidden.includes(areaId)
      ? get().planHidden.filter(id => id !== areaId)
      : [...get().planHidden, areaId];
    set({planHidden});
    save(PLAN_HIDDEN_KEY, planHidden);
  },
  setAllDayCollapsed: allDayCollapsed => {
    set({allDayCollapsed});
    save(ALL_DAY_KEY, allDayCollapsed);
  },
  setDescriptionCollapsed: descriptionCollapsed => {
    set({descriptionCollapsed});
    save(DESCRIPTION_KEY, descriptionCollapsed);
  },
  setWeekRollover: weekRollover => {
    set({weekRollover});
    save(ROLLOVER_KEY, weekRollover);
  },
  setWeekHours: weekHours => {
    set({weekHours});
    save(WEEK_HOURS_KEY, weekHours);
  },
}));

/** A draft for `date` from `start` minutes; the end defaults to start + 1 h. */
export function draftAt(
  date: ISODate,
  start: number,
  end = start + 60,
  allDay = false,
): Draft {
  return {
    mode: 'event',
    ...timesFrom(date, start, end - start),
    allDay,
    title: '',
    notes: '',
    color: EventColor.UNSPECIFIED,
  };
}

/** A draft starting at the next full hour (today by default), with the default event length. */
export function nextHourDraft(date: ISODate = todayISO()): Draft {
  const start = Math.min(new Date().getHours() + 1, 23) * 60;
  const length = useStore.getState().data.settings.defaultEventMinutes;
  return draftAt(date, start, start + length);
}

/**
 * Folded groups used to be kept per device, by group id (and
 * `<project id>:none` for "No group"). They're in the data now, so they sync:
 * this moves them there once.
 */
export function adoptFoldedGroups() {
  const keys = new Set(loadList(GROUPS_KEY));
  if (!keys.size) return;
  const {data, setGroupCollapsed} = useStore.getState();
  for (const p of data.projects) {
    if (keys.has(`${p.id}:none`)) setGroupCollapsed(p.id, null, true);
    for (const g of p.groups)
      if (keys.has(g.id)) setGroupCollapsed(p.id, g.id, true);
  }
  try {
    localStorage.removeItem(GROUPS_KEY);
  } catch {
    // Tried again next time.
  }
}
