/**
 * @fileoverview Numbers to tune by hand: how much a list shows, calendar
 * sizes, how long things wait, stay cached or are kept. Each comment says
 * what it changes and where.
 *
 * Not here, on purpose: sizes that must match a CSS class (they sit next to
 * that class), the data format's schema version (storage/codec.ts; changing
 * it needs a migration) and lookup tables.
 */

// Week journal (views/week_view.tsx)

/**
 * Backlog rows shown at first, and added by each "Show more". Hundreds of
 * draggable rows take a second or more to draw, and the week grid redraws
 * them when the week changes.
 */
export const BACKLOG_ROWS = 50;
/** The same for the missed sessions above the backlog. */
export const MISSED_ROWS = 20;

// Long-term plan (views/plan_view.tsx, model/horizon.ts)

/** The capacity of a week is the average of this many past ones. */
export const PLAN_PACE_WEEKS = 8;
/** The lengths the page offers, and the one it opens with. */
export const PLAN_LENGTHS_WEEKS = [
  {weeks: 5, label: 'Month'},
  {weeks: 13, label: 'Quarter'},
  {weeks: 22, label: 'Semester'},
  {weeks: 52, label: 'Year'},
] as const;
export const PLAN_WEEKS = 22;
/** The weeks a phone lists. */
export const PLAN_PHONE_WEEKS = 22;
/** Tasks a hovered week lists; the rest are summed up in a line. */
export const PLAN_CARD_TASKS = 12;
/** Weeks the page moves by at a time. */
export const PLAN_STEP_WEEKS = 4;
/** The height of the strip's bars, at first and within these, in pixels. */
export const PLAN_STRIP_PX = 60;
export const PLAN_STRIP_MIN_PX = 40;
export const PLAN_STRIP_MAX_PX = 360;
/** An hour a week in a project's row, in pixels. */
export const PLAN_HOUR_PX = 6;
/** A week narrower than this has no number on it. */
export const PLAN_NUMBER_MIN_PX = 20;
/** A week at least this wide names the tasks its hours are for. */
export const PLAN_TASKS_MIN_PX = 90;
/** What can wait: projects with nothing due in this many days after the week. */
export const PLAN_WAIT_DAYS = 35;
/** How many of them a week that's too full offers. */
export const PLAN_WAIT_ROWS = 3;
/** Lines a project's task names may take; those with no room show on hover. */
export const PLAN_NAME_LINES = 3;

// Work page (views/work_view.tsx)

/** Weeks shown before and after the one in focus when the page opens or jumps. */
export const WORK_WEEKS_BEFORE = 8;
export const WORK_WEEKS_AFTER = 4;
/** Weeks added at a time, scrolling near the top or the bottom. */
export const WORK_WEEKS_MORE = 8;
/**
 * "+ hours" on a day with nothing logged or planned starts at this; a day
 * with a plan starts at its planned hours.
 */
export const LOG_HOURS_DEFAULT = 8;
/** The same on a day that already has something logged. */
export const LOG_HOURS_MORE = 1;

// Home (views/home_view.tsx)

/**
 * What Home's calendar shows on a device that hasn't picked: 'day', '3day'
 * (from the start day) or 'week' (the calendar week).
 */
export const HOME_CALENDAR_DEFAULT = '3day';

// Phones (views/today_view.tsx, components/phone/)

/** The lengths the Plan sheet offers for a session, in hours. */
export const PLAN_LENGTHS = [0.5, 1, 1.5, 2, 3];
/** The first and last hour it offers to start at, planning a week. */
export const PLAN_START_HOURS = [7, 21] as const;
/** The days the Plan sheet offers, from today or the week shown on. */
export const PLAN_DAYS = 7;
/** Tasks offered when planning from a day's side (the Week page's "+ plan"). */
export const DAY_PLAN_ROWS = 30;
/** Tasks to plan shown on Today; the rest are a tap away. */
export const TODAY_TO_PLAN_ROWS = 3;

// Suggested sessions (model/suggest.ts, components/suggest_sessions.tsx)

/**
 * The longest session a suggestion gives a day while there's room on other
 * days; past that, the free time left is filled, the latest days first.
 */
export const SUGGEST_SESSION_MAX_HOURS = 2;
/** A day with less free time than this gets no new session. */
export const SUGGEST_SESSION_MIN_HOURS = 0.5;
/** Suggested lengths are in steps of this many minutes (the last one aside). */
export const SUGGEST_STEP_MINUTES = 15;
/** How far before the due date a suggestion looks for free time. */
export const SUGGEST_DAYS_BACK = 42;

// Calendar (components/time_grid.tsx, components/month_grid.tsx)

/** Height of an hour in the calendar's time grid, in pixels. */
export const CALENDAR_HOUR_PX = 48;
/** The same on Home's three days. */
export const HOME_HOUR_PX = 44;
/** Dragging this close (px) to the top or bottom of the hours scrolls them. */
export const DRAG_SCROLL_ZONE_PX = 40;
/** How fast at the very edge, in pixels per second: about five hours. */
export const DRAG_SCROLL_PX_PER_S = 240;
/**
 * Held below the hours, a dragged end goes on past midnight: after the first
 * (ms), by 15 minutes every second one (ms).
 */
export const DRAG_PAST_MIDNIGHT_DELAY_MS = 500;
export const DRAG_PAST_MIDNIGHT_STEP_MS = 150;
/** The longest event past midnight (h) made by dragging into another day's column. */
export const DRAG_OVERNIGHT_MAX_H = 18;
/** Items per day in the all-day row while it's collapsed. */
export const ALL_DAY_COLLAPSED_ITEMS = 2;
/** Entries a month view cell shows before "N more". */
export const MONTH_CELL_ENTRIES = 3;
/**
 * Hours of the untimed session an "All day" new task (the create card's
 * Task tab) gets on its day. A timed one gets its time instead.
 */
export const ALL_DAY_TASK_SESSION_HOURS = 1;

// Settings (views/settings_view.tsx)

/** Characters of the commit hash shown as the app's version. */
export const VERSION_COMMIT_CHARS = 7;

// Dragging (dnd.ts)

/**
 * How long a finger must rest on a block or row before it drags it; moving
 * sooner scrolls instead.
 */
export const TOUCH_DRAG_DELAY_MS = 250;
/** How long a finger rests on a task, without moving, to start selecting tasks (phones). */
export const LONG_PRESS_MS = 500;
/** How far (px) the finger may wander during that press; further, it's a scroll. */
export const LONG_PRESS_SLOP_PX = 10;
/** The buzz that confirms a long press, where the phone can (not iPhones). */
export const LONG_PRESS_BUZZ_MS = 15;

// Toasts and undo (toast.ts)

/** How long a toast stays, without and with an Undo button. */
export const TOAST_MS = 3000;
export const TOAST_WITH_UNDO_MS = 6000;
/** Changes Ctrl+Z can go back. */
export const UNDO_STEPS = 50;
/** A pause (ms) in typing after which Ctrl+Z goes back to it, not further. */
export const UNDO_TYPING_PAUSE_MS = 30_000;

// Saving and Drive sync (storage/autosave.ts, sync/setup.ts)

/** Save to this browser this long after the last change. */
export const AUTOSAVE_DELAY_MS = 400;
/** Upload to Drive this long after the last edit. */
export const SYNC_AFTER_EDIT_MS = 3000;
/** While the tab is visible, look for changes from other devices this often. */
export const SYNC_POLL_MS = 2 * 60_000;
/** Coming back to the tab syncs, but not more often than this. */
export const SYNC_ON_RETURN_MIN_MS = 15_000;
/**
 * A request to Google without an answer is given up after this long: one left
 * open while the phone slept may never get any, and later syncs wait for it.
 */
export const GOOGLE_TIMEOUT_MS = 30_000;

// Session timer (model/timer.ts, components/timer_card.tsx)

/**
 * A timer running longer than this many hours was probably forgotten: the app
 * asks when the session ended, rather than ending it now.
 */
export const TIMER_FORGOTTEN_HOURS = 12;
/** How often its time in the header is brought up to date, in ms. */
export const NOW_CHECK_MS = 5_000;

// Fetched data (google/use_google_events.ts, usos/timetable.ts)

/** Google Calendar events are reused this long before they're fetched again. */
export const GOOGLE_EVENTS_FRESH_MS = 5 * 60_000;
/** The same for the USOS timetable. */
export const USOS_TIMETABLE_FRESH_MS = 30 * 60_000;

// Limits on what's read (usos/fetch.ts, curriculum/curriculum.ts)

/** A timetable is a few hundred kB; anything much bigger is the wrong link. */
export const USOS_ICAL_MAX_BYTES = 5_000_000;
/** In an imported curriculum, lecture numbers above this are taken as a mistake. */
export const CURRICULUM_MAX_LECTURE = 500;
/** The most lectures one curriculum topic can span. */
export const CURRICULUM_MAX_LECTURES_PER_TOPIC = 100;
/** Tasks from a prompt: the most tasks one answer may bring (the rest are dropped, with a warning). */
export const PROMPT_TASKS_MAX = 200;

// Climbing log (climb/, docs/climbing.md)

/** The grade buttons, from and to, unless set in Settings: Font. */
export const CLIMB_BUTTONS_FONT = ['4', '7A+'] as const;
/** The same in V grades. */
export const CLIMB_BUTTONS_V = ['V0', 'V8'] as const;
/** The colours offered for a gym's labels, as name and hex. */
export const CLIMB_COLOURS: readonly (readonly [string, string])[] = [
  ['Green', '#22c55e'],
  ['Yellow', '#facc15'],
  ['Orange', '#f97316'],
  ['Blue', '#3b82f6'],
  ['Red', '#ef4444'],
  ['Pink', '#ec4899'],
  ['Purple', '#a855f7'],
  ['Black', '#0a0a0a'],
  ['White', '#f5f5f5'],
  ['Grey', '#9ca3af'],
];
/** How long the log's current-tab mark takes to slide to a new tab. */
export const CLIMB_TAB_SLIDE_MS = 120;
/** Changes the log's Undo can go back. */
export const CLIMB_UNDO_STEPS = 50;
/** How long the log's undo bar stays after a change. */
export const CLIMB_UNDO_BAR_MS = 6000;
/** How long after the last key a session's notes are saved. */
export const CLIMB_NOTES_SAVE_MS = 300;
/** Days of sessions a finished session is compared with. */
export const CLIMB_COMPARE_DAYS = 30;
/** Rows in a chart by grade; the easiest grades beyond it are summed ("5 and below"). */
export const CLIMB_CHART_ROWS = 7;
/** Grade groups the columns of climbs per week (or month) stack. */
export const CLIMB_COLUMN_GROUPS = 6;
/** Beyond this many weeks, Progress's columns and lines go by month. */
export const CLIMB_MAX_WEEKS = 26;
/** Hours after its last climb (or its start) when a running session looks forgotten. */
export const CLIMB_FORGOTTEN_HOURS = 3;
/** Finished sessions listed on Today. */
export const CLIMB_TODAY_SESSIONS = 3;
/** The same with room for a second column. */
export const CLIMB_TODAY_SESSIONS_WIDE = 6;
/** Weeks in History's "sessions a week". */
export const CLIMB_HISTORY_WEEKS = 12;
/** Around the card with a chart's numbers: to its column or row, and to the screen's edge. */
export const CLIMB_TIP_GAP_PX = 8;
