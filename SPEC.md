# Personal Dashboard — Spec

One place for all ongoing life and professional projects: status, progress,
deadlines, a weekly bullet-journal plan with hours per day, and (later) a
two-way Google Calendar integration. Primary user: a working SWE-SRE who also
studies CS and accumulates a backlog of lectures and projects.

Status (2026-10-13): v1–v1.6 are implemented: the local app, keyboard
shortcuts, a **read-only** Google Calendar integration, a quality and polish
pass, and the USOS timetable import (4.2); from v2, Google Drive sync (4.3).
See README.md for running and deploying it.

## 1. Architecture

| Decision | Choice |
|---|---|
| Hosting | Static site on GitHub Pages, no backend. Deployed by GitHub Actions from `main` only (see 6). |
| Storage (v1) | Browser storage (IndexedDB), as protobuf binary (see Data schema in 6). Settings → Data exports protobuf's JSON form (readable) or the protobuf binary (`.binpb`, exactly as stored and as on Drive); Import takes either, telling them apart by content (JSON starts with `{`), and upgrades older schema versions as it reads. |
| Storage (v2) | ✅ IndexedDB stays the local copy on every device; Drive sync (4.3) keeps a protobuf file in the user's Google Drive in step with it (`drive.file` scope — the app sees only files it creates). |
| Auth | Google sign-in (Google Identity Services token model, browser only, no refresh tokens) with an OAuth Client ID from a GCP project the user owns, in "testing" mode. It asks only for what's on: read-only Calendar access while the calendar is connected (4.1), and `drive.file` while Drive sync is on (4.3); each token carries just those. The access token lives in `sessionStorage` and expires after an hour (Reconnect). |
| Devices | Desktop-first, phone usable. Below 640px: a header with the page's name, and the pages either as tabs along the bottom (Home, Projects, Calendar, Week, Plan, Work, with Settings at the top right; the default) or in a menu (☰) that opens a drawer listing all seven, chosen in Settings → App for this device only (kept in localStorage, like the theme); toasts sit above the tabs; Home is Today, an agenda (3.0); the calendar opens in 3-day view when the default is Week; an event's card and the create card open as a sheet at the top of the screen, no taller than what the keyboard leaves visible (beside their block, the keyboard pushed them about and covered them); Settings rows stack, and the week journal is a list of days with tabs for the backlog and month notes (3.2); a project's tasks are a list (3.3). From 640px to 1024px Home scrolls: the calendar, then the planned sessions, projects and work cards at full length (beside the calendar, from 1024px, they share its height). Installable as an app (PWA; Settings → App), and usable offline after the first visit (a service worker caches the app's own files only, never API calls). |
| Stack | React + TypeScript 6.0 + Vite, Tailwind CSS, dnd-kit (drag and drop), Zustand (state), Radix Popover. TypeScript stays on 6.0 (the last release with a JavaScript API) until ESLint's TypeScript support handles 7. |
| Visual style | Dense, dark-first dev-tool look (Linear/Grafana-like): compact, monospace accents. |

## 2. Data model

```
Area            e.g. University, Work, Personal, Side projects
 └─ Project     e.g. "Operating Systems (course)", "Homelab migration"
     ├─ overviewDoc   markdown description: goals, links, decisions (one living doc)
     ├─ log[]         timestamped progress entries ("2026-10-10: finished part 2")
     ├─ progressMode  'checklist' | 'hours' | 'manual'
     ├─ groups[]      { id, name, collapsed }   folders for its items, e.g. "Classes", in display order
     ├─ startDate?, dueDate?
     ├─ importGroupId?  the group USOS classes and curricula were last imported into
     ├─ ungroupedCollapsed  "No group" is folded
     └─ Item          class | assignment | exam | task   (class: a lecture, lab, tutorial or seminar)
         ├─ title, dueDate?, heldOn? (class date), estimateHours?, status, notes (markdown)
         ├─ source?   { kind: 'usos', eventId }  (for auto-created items)
         ├─ groupId?  one of its project's groups
         └─ Allocation[]   { date, start?, plannedHours, done, actualHours, forWeek? }

CalendarEvent   { kind (event | reserved), date, start, end, title, notes, recurrence?, skippedDates[], seriesId?, seriesDate? }   local in v1; Google Calendar in v2
WorkSpan        { date, start, end, note?, hours? }   the work log: time actually worked; hours alone (start and end empty) when logged without a time slot
```

- **Groups.** A project's items can be put in named groups, one level deep
  (no groups inside groups). Deleting a group keeps its items, in no group;
  an item whose group is gone (e.g. deleted on another device) is in no group
  too. Groups only arrange the project panel: progress, the backlog and the
  calendar ignore them.

- **Time blocks.** An allocation with a `start` time is a time block on the
  calendar. Without one, it sits in the day's "todo" strip.

- **Allocations.** An item can be split across several days (e.g. 1h today,
  1h tomorrow). Each allocation is a separate block in the week grid.
- **Picks.** An allocation can be for a week, with no day yet (`forWeek`;
  its `date` is then the week's Sunday). It counts in its week, not on any
  day, and a task whose hours are only picked still needs time. Planning the
  task on a day of that week uses up its pick first.
- **Actuals.** Checking off an allocation logs `actualHours = plannedHours`.
  You can edit the number if it differed.
- **Timers.** A session being timed is `{ startedAt, itemId?, kind, title? }`
  (3.12): for a task, or by its kind an event, reserved time or work.
- **Item completion** is independent of its allocations. An item is done only
  when it is marked done, because you may finish early or need an extra session.
- **Status** (every item kind): To do → In progress → Done. Older lecture stages migrate on load (watched → in progress; notes/revised → done).

### Progress (per project, chosen by `progressMode`)

- `checklist`: done items / total items (e.g. 7/13 lectures).
- `hours`: hours spent on all items / the sum of their sizes. A done
  item's size is the hours spent on it; an open one's is its
  `estimateHours`, or the hours spent if more. So a done item counts in
  full, and one over its estimate takes no progress from the others.
- `manual`: slider 0–100%.

A new project counts `hours`. Projects made before that kept `checklist`,
their default then, and stay as they are.

## 3. Views

### 3.0 Home (landing page)
- A calendar of **Day**, **3 days** or **Week**, picked at its top right and
  kept per device (localStorage, like the theme: a phone may want fewer days
  than a desktop); 3 days until picked. Day and 3 days start today by
  default and ‹ › move them a day at a time; Week is the calendar week
  holding the start day (weeks start on the day set in Settings) and ‹ ›
  move it a week. Today jumps back, and the date label opens a mini month
  (`#/home/<start date>`).
- The planned sessions for the same days (labelled Yesterday / Today /
  Tomorrow where that fits), with checkboxes and a link to the missed ones.
- **To plan**, under them: the tasks that still need time (the Week page's
  backlog, in its order), each with what's due, what's left to plan and its
  project. **Plan** opens a menu: a length (30m to 3h; the task's usual
  session at first) and the next seven days, each with the room it has
  ("1h free", amber when the session wouldn't fit, "full"). Picking a day
  plans the session there, with a toast that names the day and offers Undo.
  No dragging, and no trip to the Week page. The title opens the task. The
  card isn't shown when nothing is left to plan. Where Home scrolls
  (below 1024px) it shows about six tasks and scrolls within.
- A compact project overview (ring, X/Y done, next deadline), sorted by the
  nearest deadline.
- A small work card under it: today's logged work (or the planned work with
  **Log as planned**) and the week's hours against its target (SPEC 3.10).
- **Signed out of Google** (on a device that uses Calendar or Drive sync, not
  one that never did): a popup, "You're signed out of Google", with **Sign
  in with Google** and **Not now**, on whatever page is open. It comes when
  the app opens signed out, and when a session ends while it's open:
  sessions last an hour, and the app ends one when its token runs out, not
  only at its next call to Google. After Not now (or Esc, or a click
  outside), or a sign-in that didn't work out, a banner above Home's planned
  sessions takes over until the device signs in; its × hides it for the
  rest of this tab. Signing in starts over: the next spell opens with the
  popup again.
- **Resizable** (from 1024px, see Layouts below): the handle between the
  calendar and the cards sets the cards' width (380px by default), and the
  one under the planned sessions sets their height (by default up to 55% of
  the column).

**On phones (below 640px), Home is Today**, an agenda, not the grid (three
narrow columns told little and were hard to tap; the grid is on the Calendar
tab):
- **The day** in the header ("Today", "Tomorrow", "Thu 12 Nov") with its
  plan in words and a bar ("1h planned of 1h 30m"), and a strip of the
  week's days to switch (a dot marks days with sessions; ‹ › move a week).
- **Schedule:** what's at a set time, in order: events, Google events,
  reserved time within the day (work; not sleep, which runs past midnight)
  and time blocks, with a line for now and what's over faded. All-day
  events and tasks due that day come first. A tap opens the event's card,
  at the top of the screen, or the task.
- **Any time today:** the sessions planned without a time.
- **Sessions** have a tick box (24px in a 44px target), their length with
  its unit, and **⋯**: a sheet from the bottom to change the length, move
  it to another day, complete the whole task or remove it.
- **To plan:** the first tasks that still need time, each with **Plan**: a
  sheet with lengths (30m to 3h) and the next seven days, each with the room
  it has ("1h free", amber when the session wouldn't fit, "full"). No
  dragging. "all N" goes to the Week page.
- **+** (bottom right) opens the create card for the day shown.
- The missed-sessions notice, the USOS and sign-in banners and the work
  card, as on desktop.
- Every change shows in the undo bar (3.6).

**Layouts.** Panes are resized by dragging the handle between them
(`components/resize_handle.tsx`): it sizes the pane on one side, the other
takes what's left, each keeps a least size, and the size is remembered on
the device (localStorage). Arrow keys move a focused handle by 16px, a
double click puts the default back, and a key or another press mid-drag
cancels. Used on Home and between the project list and the project panel; a
new place is a usePaneSize and a ResizeHandle between two panes.

### 3.1 Projects pane view
A grid of project cards, grouped by area. Clicking a card opens the project's
details in a panel on the right (`#/projects/<id>`); Esc closes it. Each card shows:
- the project name
- a progress ring with the percentage, filling as progress grows
- **X/Y done** (count of items)
- the next deadline with a countdown, turning red when it is close

More card content will be decided by iterating on the UI.

### 3.2 Week view (bullet journal)
A single screen with no page scroll. It always runs Monday–Sunday (the week
start in Settings is for the calendar):

```
┌─────┬─────┬─────┬─────┬─────┐
│ Mon │ Tue │ Wed │ Thu │ Fri │
├─────┴─────┼─────┴─────┴─────┤
│ Sat + Sun │ Month / Someday │
└───────────┴─────────────────┘
```

Each day box is a hybrid of three parts:
1. Calendar events (read-only, in v2) at the top.
2. Structured blocks ("Lecture 5 – OS · 2h", with a checkbox and a link to its
   project). These are allocations. On hover, **complete** marks the whole
   task done (the checkbox ticks off only the session) and **×** takes the
   session off the plan.
3. A freeform text area for anything else.

- **Planning is manual.** Drag items or allocations into days and set hours.
- **Next week's days in place.** Late in the week the days ahead matter more
  than the ones gone by:
  - **Past days: next week** (a switch in the top bar, on this week only,
    remembered per device) shows next week's day in place of each day that's
    past: on a Saturday, Mon–Fri show next week's Mon–Fri next to today and
    Sunday.
  - Each day's ›/‹ (in its header) shows that weekday in the other week, by
    hand; it resets on another week or when the switch changes.
  - Next week's days have a dashed border and a "next week" tag. They work
    like any day: drops, notes and sessions go to the date shown. The week's
    total still counts this week.
- **Capacity** is inferred per day:
  - Start from **the whole day (24h)**, less its **reserved time** (sleep,
    work…) and its timed **calendar events** (local and busy Google ones):
    each minute once, however many of them overlap (an event on reserved
    time takes it once). All-day events take nothing. Sleep from 23:00 is
    23:00–24:00 on its day and 00:00–07:00 on the next.
  - Add a **global adjustment** (± hours on every day, e.g. −3h for meals,
    travel and rest) and the day's own **± delta**. A **fixed value** set for
    the day overrides the calculation.
  - The breakdown says it line by line: the whole day 24h, reserved time,
    events (their time outside reserved time), the adjustments, capacity,
    planned. A
    day without any reserved time says so: all 24 hours count until your
    sleep is on the calendar.
  - Adjustment changes are stored as rules with an effective date and apply
    from today on. Past days keep their old values, and their per-day tweaks
    are locked.
  - **Until November 2026 a planning window** per weekday (by default
    18:00–21:00 on weekdays, 10:00–16:00 at weekends) was the starting
    point, with only what was inside it counted. The windows stay in the
    data, unused, so older versions of the app can still read it.
  - In columns under 100 px wide (the calendar's week on a phone) the badge
    shows the planned hours over a small bar of the capacity.
  - Click a day's "planned/capacity" badge for the breakdown and the per-day
    controls. A day turns red when it is over capacity.
  - The planned hours set against capacity are the untimed sessions plus the
    timed ones (time blocks), except their part on reserved time or an
    event: that time is already out of the capacity, so it isn't taken
    twice.
- **Reserved time** (e.g. sleep 23:00–07:00, work 09:00–17:00) is a kind of
  event: reserved events, which usually repeat (see Repeating events in 3.4).
  - **Drawn with diagonal hatching** on the calendar. Events can still go
    there. It takes capacity, like an event (each minute once). The month
    view leaves it out.
  - **Can end after midnight** (sleep), like any event (see Events past
    midnight in 3.4).
  - **The block's label** (top right, above events) is its handle: drag it
    to move the block, also to another day or past midnight; drag the
    block's top or bottom edge to resize it. Like any repeating event dragged on the calendar,
    that changes that day only. The block itself stays see-through, so
    clicking it still creates an event.
  - **Clicking the label** opens its event card: label, times, Repeat, and
    for a repeating one "Changes apply to" and **Back to the repeating
    event**. No colour. All of it is undoable.
  - **Created** with the quick-create card's **Reserved** tab: a label (e.g.
    Gym), times and Repeat, no all-day.
  - **Before schema version 3,** reserved time lived in Settings (per
    weekday, versioned with the capacity rules, and a day's own once edited
    on the calendar). The step to version 3 turns it into reserved events:
    the same range on several weekdays becomes one repeating event from the
    rule's date to the next rule's, and a day with its own reserved time
    gets one-off events while the repeating ones skip it. Settings → Capacity
    says how capacity is counted, lists the reserved time on the calendar
    (or warns there's none) and has the global adjustment.
- **Overdue tray.** Unfinished allocations from past days move to a "missed"
  tray that is visible on today, so you reschedule them deliberately. They are
  never moved automatically.
- **Month / Someday** box has two tabs, and beside them the week's hours, done
  and planned, against the hours you usually spend in a week (3.11), or
  against the free time of its days when that's less:
  - *Tasks*: first **what the week needs**, by project: the project's share of
    the week on the long-term plan (3.11), plus what was due before the week
    and isn't planned, and the tasks to spend it on, the ones due first. A
    project's hours don't change as they're planned ("2h of 5h 30m"). What's
    due in the week is always there, and its projects come first.
    **+ 5h 30m** on a task picks it for the week, before it has a day. The
    total counts it, in a lighter part of the bar, so you see when the week
    is full before placing anything.
    **No day yet**, beside the list, holds what's picked until it's placed or
    dropped (×): drag it onto a day, or **Place** it from a menu of lengths
    and days. Either plans up to 2h (the menu can say another length) and
    keeps the rest there. A session dragged onto the box goes back to it.
    The rest of the backlog is folded under **Other tasks**: open items that
    still need time on the plan. For items with an
    estimate, that is while spent + planned hours are below the estimate; for
    items without one, it is while they have no open allocation. It can be
    filtered by area. The overdue tray is on top. Long lists show their
    first rows (50 backlog tasks, 20 missed sessions) and a "Show more"
    button: hundreds of draggable rows took over a second to draw, and the
    grid redraws them when the week changes.
  - *Month notes*: freeform text for the month.

- **On phones (below 640px)** the week is a list, not seven boxes, and
  everything a drag does has a button:
  - The header has the week ("9 Nov – 15 Nov", which opens the picker), its
    hours against the usual ones with a bar, ‹ ›, and three tabs: **This week**, **To plan
    · N** and **Month notes**.
  - Each day: its name, its plan ("1h planned of 3h"), its sessions (as on
    Today: tick, length with its unit, ⋯ to change or move), its note (one
    line, "+ note", until there is one) and **+ plan**: a sheet with the
    day's free time and the tasks that still need time; a tap plans one
    there.
  - **Missed** sessions are at the top with **Today** and **Tomorrow**
    (one tap moves one) and ⋯ for another day or removing it.
  - **To plan** lists what the week needs, where one tap picks a task
    (**+ 5h 30m**) and the next places it (**Place**), then the rest of the
    backlog with a filter by area and Plan on each task: a day, or the week
    with no day yet.
  - **No day yet** is above the days, with **Place** on each task. **+ plan**
    on a day lists those first.

- **Week picker.** Click the "W41 5 Oct – 11 Oct" label and pick any date to
  jump to its week (`#/week/<monday>`). A link to any other day opens the week
  containing it.

### 3.3 Project panel
The project's items, description (its overview doc, Markdown), progress log
and details, as tabs in the side panel.

- **The header** is the progress ring, the name (click to rename), and a
  line with the area and the due date ("University · due 15 Dec (in 45d)",
  "· archived" if so), which opens the details. New USOS classes show as a
  banner under it.
- **Details** holds what's changed now and then rather than every day: the
  area, how progress is computed (items done, hours spent / estimate, or set
  by hand with a slider), the due date and the USOS course pattern; **Add
  many items** (Import curriculum…, and Numbered series… for "Lecture 1…13");
  and **Archive** / **Delete**, each with a line on what it does. After a
  numbered series is added, or while a curriculum is being imported, the
  panel shows the items.
- **The items toolbar** is the done count, "hide done" and **+ group**.
- **The date column** says which date it is: "due in 4d" (coloured by how
  soon) or, for a class without a due date, "held 2 Nov".

- **Description next to the items.** On a wide panel (56rem and up) the
  rendered description is a column to the right of the task list; on a
  narrower one (phones, the default split on a small laptop) it is a
  collapsible block above the list, showing its first line when collapsed
  (remembered per device). Edit switches it to a textarea, saved as you
  type; double-click works too. An empty description is only a small
  "+ Add a description" link. The description tab keeps the full-height
  editor.
- **Kinds are icons:** a cap for a class, a page for an assignment, a pen for
  an exam, a box for a task (none for Other), named on hover and for screen
  readers; the task card and the phone list say the word. No abbreviations
  to learn.
- On narrow panels (a wide project list) the items table drops its estimate
  and spent/plan columns, which the task overlay shows, and long titles are
  cut short, so the table never scrolls sideways.
- **On phones (below 640px)** the tabs are words across the width (Tasks,
  About, Log · N, Details), and the items are a list, not the table:
  - **One tap opens a task.** Its row is the title and a line in words: the
    kind ("Assignment"), "due in 3d" or "held 12 Nov", and the hours with
    units ("1h 30m of 4h").
  - **The circle left of the title moves it on:** to do → in progress →
    done → to do. Each tap is one undo step, offered in the undo bar (3.6).
  - **Done tasks fold** under "Done · N" at the end of their list.
  - **Adding needs only a title** (Enter or +). The options button next to
    the field opens the kind, due date, estimate and group.
  - **Groups** fold as on desktop. A group's ⋯ opens a sheet: rename, move
    up or down, delete (its tasks stay). "group" above the list adds one. A
    task changes group in its card.
  - Selecting several tasks and dragging are left to wider screens.
- **Groups** (folders for items, e.g. all classes of a course). Each group is
  a collapsible header with its name (click to rename), item count and
  done/total, in the project's group order. Items in no group come first,
  under "No group", then the groups. The add field sits at the top of the
  list, right above them; it adds to no group.
  Folded groups (and a folded "No group") are kept in the data, so they stay
  folded after a reload and sync to other devices. Folding is a quiet undo
  step. Folds that earlier versions kept per device are moved into the data
  once.
- **+ group** creates one. A row's folder button (on hover) or the Group
  select in the task overlay moves an item. A group's ⋯ menu moves the
  ungrouped items of a kind (e.g. every class not yet in a group) into it in
  one step; items already in another group stay where they are. It also
  moves the group up or down, or deletes it: its items stay, in no group,
  and Undo brings it back. An empty group offers the same one-step moves.
- **Reordering:** drag a group by the grip left of its name (it shows on
  hover; always on touch screens, where a press starts the drag). A line
  shows where it lands, above or below the group under the pointer; Esc
  cancels. "No group" stays first. Undoable, without a toast.
- **Selecting tasks:** click a row to select it (tinted); double-click it,
  or press Enter on its title, to open the task. Shift-click selects every
  task from the last clicked one to this one, both included, in the order
  they're listed (done tasks hidden by "Hide done" and tasks in folded groups
  aren't listed). Ctrl/Cmd-click adds or removes one row. With two or more
  selected, a bar floats below the list with how many, **Move to…** and
  **Clear**; Esc clears the selection before it closes the panel (not while a
  task or a dialog is open).
- **Moving several tasks:** drag any selected row onto a group, or onto
  "No group", to move them all: the group lights up, a label says "3 tasks",
  and a toast offers Undo.
  A row that isn't selected drags alone. Rows drag from anywhere but their
  text fields (a press on touch screens); not while the project has no
  groups.
- An open group has its own add field, whose kind follows the group's last
  item; a numbered series (Details) can add into a group too.
- **Done items sink to the bottom** of their group (or of "No group"), so
  they don't mix with open ones; both parts keep the planning order (due
  date, then class date, then title).

### 3.4 Calendar (Google-Calendar-like)
- **Sidebar:** a Create button, a mini month (click a day to jump to it; the
  visible range is tinted), and "My calendars" toggles to show or hide events
  and each area's sessions (stored per device). The toolbar's ☰ hides or
  shows it, sliding: from 1024px it sits beside the calendar (its width
  slides, so the days widen smoothly) and the choice is remembered on the
  device; narrower (phones too) it slides in over the calendar and out again
  on a tap outside, Esc, or a day picked in it. Hidden, it can't be tabbed
  into; with reduced motion it doesn't slide.
- **Toolbar:** across the whole page, as in Google Calendar: ☰ at the far
  left (above the sidebar, so it stays put), Today, ‹ ›, the period title,
  and a view switcher
  (Day / 3 days / Week / Month). Routes look like `#/calendar/<view>/<date>`.
  Coming to the calendar from another page always opens the **default view**
  (Settings → Calendar, Week by default) at today.
- **Week start.** The Week and Month views, and the mini months (sidebar,
  date fields), start their weeks on the day set in Settings → Calendar
  (Sunday by default). The week number is the ISO week of the week's middle
  day, i.e. the ISO week holding most of its days: exactly the ISO week for a
  Monday start, the Wednesday's for a Sunday start. The week journal ignores
  the setting: it always runs Monday–Sunday.
- **Time grid:**
  - Click a slot for an event of the default length (Settings → Calendar,
    1 h by default), starting on the half hour, or on the quarter hour for
    defaults under 30 min. Drag to select any range in 15-minute steps; even a
    tiny drag gives a 15-minute event. Either opens a floating quick-create card next to the
    selection, not a modal.
  - Click the all-day row for an all-day event.
  - **Events past midnight:** any event of ours, reserved time included, may
    end the next day (a party 22:00–02:00): an end before the start means
    that, and the card says which day it ends on. It stays under a day long.
    It's drawn as one event in two pieces, at the end of its day and the
    start of the next, also across a week's edge (`model/pieces.ts`); each
    day's capacity counts its own piece. Month, the phone's agenda and a
    repeating event's rule go by the day it starts.
    Either piece can be dragged: the whole event moves, keeping its length,
    and may start or stop running past midnight. Each piece's edges resize
    it, the ones at midnight included: an event's evening bottom dragged up
    ends it that evening, its morning bottom dragged up to midnight ends it
    at 00:00, and reserved time's top edges move its start the same way.
    Clicking either piece opens the card beside it.
    Time planned for a task stays within its day: on the Time block and Task
    tabs such a time ends at midnight.
  - The quick-create card has **Event | Time block | Task | Reserved** tabs,
    like Google Calendar's, between the title (or task search) and the rest of
    the card. The tabs come from one table (`DRAFT_MODES` in `ui.ts`: label,
    whether it can be all day, whether it repeats), so a new kind is a row
    there plus its case where the card saves.
  - **Task** creates a new task, like Google Calendar's Task: a title, a
    project (the one used last, else the first open one) and a kind (Task by
    default), with optional notes, planned on the card's date and **without a
    due date** (the day is when you'll do it, not when it's due; set one in
    the task's card). With a time, the time is planned for it as a session
    (and is its estimate); "All day" plans an untimed session that day (1h, `ALL_DAY_TASK_SESSION_HOURS` in `src/config.ts`)
    instead. The card says which ("10:00–11:00 on 6 Nov planned for it (1h).
    No due date."). One undo step.
  - **Time block** plans time for one of your existing tasks: search tasks by
    title or project (without a query it lists the ones that still need
    time, with the hours left), and Save adds a session at the chosen time.
    The search finds done tasks too, after the open ones and marked
    "done": time put on a done task on a day up to today is done at once,
    as time spent on it (later days stay planned). Converting an event into
    a time block (below) uses the same search.
    The block is that session, so moving, resizing or deleting it changes
    the task's plan; there's no separate event to keep in sync.
  - Drag blocks to move them, and drag a block's bottom edge to resize it.
    With a finger, a block (or a week journal row) drags after a long press
    (250 ms, `TOUCH_DRAG_DELAY_MS`); a swipe that starts on it scrolls, as
    it would anywhere else. The mouse drags after 5 px.
    While a drag lasts (moving, resizing, selecting slots, a week journal
    row, a card), any key or another press (a second mouse button or
    finger) cancels it, as in Google Calendar: what was dragged goes back,
    the key does nothing else, and the release doesn't click
    (`drag_cancel.ts`).
  - Click an event for its card; click a session for the task overlay.
  - **The event card opens read-only,** like Google Calendar's: ✎, delete
    and × at the top, then the colour and title, when ("Tuesday 10 November
    · 19:00 – 20:30", "(the next day)" for one past midnight), how it
    repeats ("Every weekday (Monday to Friday)") and the description, with
    its line breaks. **✎** (or **e**) makes it editable, with the cursor in
    the title; changes apply as they're made, and **Done** goes back to
    reading. A card opens read-only every time; one whose occurrence gets
    an id of its own while being edited stays as it is, with the cursor in
    place. A title or description is saved in a pause while typing, and the
    field keeps the text as typed until it's left.
  - **Changing an entry's type:** the event card (events and reserved time),
    once ✎ is pressed, has the same **Event | Time block | Task | Reserved**
    tabs as the create card, under the title.
    - **Event ⇄ Reserved** applies at once, to the occurrences "Changes
      apply to" says. Reserved time needs a time, so an all-day event says
      so instead.
    - **Task** asks for a project (the course: the one used last, else the
      first open one) and a kind, and says what happens ("A new task with
      its title and description, planned 19:00–20:30 on 10 Nov; the event
      goes."). **Make it a task** creates the task, without a due date and
      with the event's length as its estimate, and plans it where the event
      was: at its time, or untimed for an all-day event.
    - **Time block** picks one of your tasks (the same search as the create
      card); **Plan it for this task** puts a session for it at the event's
      time. It needs a time.
    - The event goes either way. For a repeating event, only that day's
      occurrence changes and the rest keep repeating. An event past
      midnight can't become planned time.
    - A task's session goes back to an event of its own from the task card
      (its sessions' calendar icon, not once done): an event named after
      the task, at the session's time, or all day without one; the task
      stays.
    - Each change is one undo step, with a toast (the undo bar on touch
      screens).
  - **Repeating events:**
    - **Repeat** in the quick-create card and the event card is like Google
      Calendar's: Does not repeat, Daily, Weekly on (its weekday), Every
      weekday (Monday to Friday), or Custom.
    - Custom means every N days or weeks, on chosen weekdays, ending never,
      on a date, or after N times (stored as the date of the last one).
    - Stored once, on the first date, with the rule and the dates it skips.
      Each occurrence is shown on its day.
    - **On the calendar, dragging or resizing an occurrence (or pressing
      Delete on it) changes that day only.** That occurrence becomes an
      event of its own, and the repeating event skips its date.
    - **The event card on an occurrence** asks what changes apply to: *This
      event* (the default), *This and following* (the repeating event is
      split there), or *All events*. Moving all events to another day moves
      every occurrence by the same number of days.
    - A new Repeat rule applies from that occurrence on, or to all of them.
    - Delete offers the same three choices, with Undo.
    - An occurrence changed on its own remembers its date in the repeating
      event; its card offers **Back to the repeating event**, which drops
      the change. The date moves along when the repeating event moves to
      another day.
- **Dragging** shows where the block will land, snapped to 15 minutes, with
  its new time ("20:00 – 21:30"), and the drop lands exactly there. The
  target is the column under the pointer. Over the all-day row, month cells
  and the week journal, a small copy hangs just below the pointer.
- **Short blocks** (under 45 minutes) show one line, "Title, 16:30", like
  Google Calendar; taller ones show the title and a time line.
- **Floating cards** open beside the block. When the block is too wide for
  that (Day view), the card overlaps the block's right edge so it stays on
  screen. The quick-create card has a top bar with a grip: drag it (or use
  the arrow keys on it) to move the card. A card stays in the window when a
  new time, or scrolling, takes its block out of it.
- **All-day row:** a multi-day event is one bar across its days, with
  pointed ends where it continues past the visible days; overlapping bars
  stack in lanes. A chevron collapses the row to 2 rows plus "N more"
  (remembered per device).
- **Deadlines:** a task with a due date shows on that day, in the all-day
  row and in month cells, as a flag chip in its area's colour (the flag turns
  red once an open task is overdue; done tasks are struck through). Clicking
  it opens the task overlay. Tasks of archived projects and hidden areas are
  left out.
- **Event colours:** a local event can take one of Google Calendar's 11
  event colours (Tomato … Graphite), picked from the colour dot in the
  card's "Events" row, like Google's calendar row; unset is the default event
  colour. The stored values are Google's own colorId, so a colour carries
  over as is once events sync with Google.
- **Google calendars** (read-only, 4.1) appear in all views in their own
  colours, with a sidebar section to show or hide each one and refresh. An
  event with its own colour is drawn in it; all-day chips start with a strip
  in their calendar's colour, like Google Calendar (not on a bar's pointed
  end continuing from before the view).
- **Month view:** click an empty cell for an all-day event. Drag entries
  between days. "N more" and day numbers open the day view.

### 3.5 Task overlay
Clicking any task (in the week view, backlog, calendar or home), or
double-clicking one in the project panel, opens an overlay with:
- the title, project, kind and status;
- the due date, class date and estimate;
- **hours**, as parts of the estimate that add up to it: "1h spent · 6h
  planned · 1h not planned yet" (spent on done sessions, planned on open
  ones, missed included), "· all planned", or "· 2h over the estimate";
  without an estimate, spent and planned only;
- every session, each with an editable date, start, planned and actual hours
  (on phones one hours column: planned, or actual once done, as in the week
  journal); dates in this card leave out the year when it's this year's.
  Lengths here (planned, actual, and the hours above) are written in hours
  and minutes ("1h 53m") and typed as "1h 53m", "45m", "1:53" or "1.5";
- **suggest sessions…** (open tasks): the hours it has left to plan (its
  estimate less spent and planned hours, missed sessions included, as in
  the backlog), spread backward from its due date, shown for review below
  the sessions (see Suggested sessions below);
- markdown notes;
- mark complete and open project, with **Close** in the bottom-right corner;
  delete is the trash icon next to × at the top, as in the event card (with
  Undo).

- **Times of day** (event and session starts and ends, work stretches)
  are typed fields with a list, like Google Calendar's:
  type any minute ("9:07", "907", "9.07") and Enter or Tab keeps it, or pick
  from the list in 15-minute steps, which opens on focus scrolled to the
  current time and moves to what's typed as it's typed. The mouse over the
  list only highlights: Enter keeps the typed time, unless the arrow keys
  chose one from the list. An end's list counts from the start and shows
  the length, going on past midnight for an event; an end typed before the
  start is the next day's for an event, and goes back otherwise, like text
  that isn't a time.
  **An end can be 00:00**, the end of the day: the list's last entry, or
  typed as 0, 00:00, 24 or 24:00. It's stored as 23:59, as before (a time
  of day can't be 24:00), and counted as midnight everywhere (lengths,
  capacity, the work log) and shown as 00:00.
  Tapped with a finger, the field is empty with the time as its hint (a
  selection would put a phone's handles over it): typing starts afresh, and
  leaving it untouched keeps the time. Esc
  closes the list without closing the card it's in. Dragging on the
  calendar still snaps to 15 minutes.

**Suggested sessions** (`model/suggest.ts`). A backward-from-deadline
spread of untimed sessions, nothing added until you say so:
- **Days:** from today, or from six weeks before the due date if that's
  later, to the day before it (on the day itself it's due). A task due today
  or earlier, or with no due date, says so instead.
- **Free time** per day: its capacity (3.2) less what's planned on it, every
  task's, in quarter hours. Today counts no more than the free time left in
  the day (what reserved time and events leave after now).
- **The spread:** each day, the latest first, gets a session of the same
  length, at most 2h (5h is 1h 45m, 1h 45m and 1h 30m), as far as its free
  time allows; a day with less than 30 minutes free gets none. If that
  isn't enough, the free time left is filled, again the latest days first,
  and whatever still doesn't fit is shown ("3h don't fit in the free time
  before then").
- **Review:** the hours to plan (editable; a task without an estimate starts
  at 0h), and one row per day with its length and the day's free time.
  Unticking a day skips it, and its hours move to other days. **Add N
  sessions** plans them in one undoable step.
- The numbers (2h, 30 minutes, quarter hours, six weeks) are in
  `src/config.ts`.

### 3.6 Feedback and motion
- Every interactive element has hover and press states, and buttons press in
  slightly.
- Popovers and menus grow from their trigger and shrink away; dialogs rise in.
- Pages fade in, and changing period (week, day, month, mini month) slides in
  from the direction you moved.
- Blocks settle in when created or dropped, slide to their new position, lift
  while dragged, and drop targets light up. Done items get a strike-through
  that draws across, and checkboxes pop.
- Progress rings fill up on load.
- **Toasts with Undo** confirm deletions and completions. Undo restores the
  data from just before the action, but only if nothing changed since, so it
  can never drop later edits. This replaces confirm dialogs: deleting a
  project or an area (with its projects) doesn't ask first either. Only
  replacing all data (import, sample data, reset) still asks.
- **The undo bar** (touch screens, where there's no Ctrl+Z): the latest
  change with **Undo**, at the bottom, also for the changes a toast doesn't
  announce (a drag, a resize, ticking a session off). Once undone, it offers
  **Redo**. It stays until the next change, its ×, or another page, rather
  than a few seconds: a slip on a phone is often noticed late. Undo toasts
  aren't shown there, so there's one Undo, not two.
- Everything respects `prefers-reduced-motion`.

### 3.7 Theme
Auto (follows the system) / light / dark. The toggle is in the header, and the
choice is stored per device. Text on the accent colour (primary buttons,
today's date) is dark navy in the dark theme and white in the light theme.

### 3.8 Settings
Sections (Calendar, Google Calendar, Capacity, Work log, Areas, Data)
are cards with a heading and a one-line hint. Calendar holds the default event
length, the default view and the first day of the week (Monday … Sunday;
Sunday by default), which is part of the synced data. Capacity rules stay per
weekday and are listed Monday first whatever the week start.

**App** offers installing the dashboard, chooses how a phone moves between
pages (tabs at the bottom, the default, or a menu; this device only), and
shows the version: the start
of the commit it was built from (7 characters, linked to the commit on
GitHub when GitHub Actions built it) and when it was built, e.g. "Version
1a2b3c4, built 4 Nov 2026, 21:35". The build stamps both in (vite.config.ts:
GitHub Actions' commit, else the checkout's HEAD), so a phone can show
which deploy it's running.

**Areas** are listed in their order, which the whole app follows (the
Projects page, the calendar's layers, the backlog's filters). Drag an area by
its grip to reorder it (a line shows where it lands). Undoable, without a
toast. On phones its colours go on a line of
their own, under the name. **×** deletes an area with its projects, their
tasks and planned time, at once and with Undo ("Deleted “University” and
its 3 projects").

### 3.9 How many actions things take (UX review, October 2026)
Counted in a browser for 37 everyday tasks, from a fresh Home page with the
sample data. One action is a click, key press, drag, scroll or typed field.
Google's own screens and Drive sync were counted from the code. Verdict: it
works, but it takes too much clicking around (see the TODO in 5).

**Quick already:** today's plan 0 (desktop); check off a session 1; open a
project from Home 1; move or time-block a session 1 drag; add an event 3;
review new USOS classes 2; page, week and view switching 1–2 keys.

**Costliest for how often they're done:**

| Task | Actions now | Why |
|---|---|---|
| Plan a backlog item onto a day | 2 by drag; 6 by clicks; 7 on phone; 52 by keyboard; 4 to give it a time | The backlog is only on Week, never next to a time grid; the task card can only add a session for today |
| Log progress on a project | 5 | The log is the panel's third tab |
| Change a status / mark complete | 3–4 | Behind a dropdown in the task card |
| Add a task | 4 (8 with due date and estimate) | Needs its project open first |
| Reconnect Google (hourly) | 2 + Google's popup | Only in Calendar or Settings |
| Add a day note | 3 | Day notes are only on Week |
| Phone: reschedule a missed session; add an event; jump to a date | 6; 4–5; 6 | Missed list at the bottom of Week; title not focused; no month picker in Calendar |
| Keyboard: check off; event at a set time | 4; 8 | Selection starts on the calendar; `c` fixes the next hour |

Also found: on a phone the calendar layers can't be shown or hidden (the
sidebar is hidden; since then, the ☰ opens it over the calendar), and a tap on a short event may hit its resize grip
(seen in emulation).

A research-based review followed in November 2026 (heuristics, measured
tap targets, text sizes, contrast and tooltips on a phone and a desktop,
walkthroughs, sources): `docs/ux_review.md`.

**The pattern:** Home answers "what's today", but nearly every change happens
somewhere else (backlog and day notes on Week, the log in the panel, status
behind a dropdown, Google reconnect in Calendar or Settings).

### 3.10 Work log (`#/work`)
The plan is reserved time named as work: reserved events with that label
(Work by default; Settings → Work log). The work log records what was actually worked, synced like everything else, in
two ways that can be mixed on a day: a **time slot** (start – end), or **hours alone** ("8h", no time of day). Hours alone
count in the day's, week's and month's totals like a time slot of that length, but they aren't drawn on the calendar.

- **The Work page**, a tab of its own (key 5), is one scrolling list of
  weeks, starting on the day set in Settings → Calendar (like the calendar;
  Home's work card counts the same week), that opens on this week
  (its heading at the top, marked "This week"). Earlier weeks are above it
  and later ones below; more load as you scroll near either end, without
  moving what's in view. Each week's heading stays at the top while you're
  in it. ‹ › and `j` / `k` jump a week from the one at the top, `t` comes
  back to this one. `#/work/<date>` opens on that date's week.
- **Each day** lists its planned work ("Planned 09:00–17:00", from the
  day's reserved events, including one changed on its own that day), what's
  logged (time slots with editable start and end, hours alone with an
  editable length such as "7h 30m", each with a remove button), and the
  day's total. A day with nothing logged, today or before, offers **Log as
  planned** (its planned work, in one step; not on later days, which haven't
  happened). A day with nothing logged shows its planned hours instead of a
  total, after a hatched swatch. **+ time slot** adds one after the last
  one, or the planned work, or 09:00–17:00. **+ hours** adds hours alone:
  the day's planned hours, or 8h, or 1h beside other entries, with the
  field focused to type over it.
- **Planned hours** are the planned work of the days with nothing logged
  yet: once a day has anything logged (a time slot or hours alone), its log
  replaces its plan. They're hatched in the accent colour, where logged
  hours are solid.
- **Lengths:** a time slot's, and hours logged alone, are written in hours
  and minutes ("8h 53m"), since they can be any number of minutes; totals (a
  day, the week, its target, "remaining" / "unplanned" / "over", the
  planned hours, the months, the Home card) in whole hours, rounded down
  ("8h logged of 40h"), to keep them short.
- **The week** shows the hours logged against its target, with a bar, its
  planned hours ("24h planned"), and what's left: "28h remaining · 8h
  unplanned", the hours not logged yet and, of those, the ones no planned
  work covers (or "N h over" past the target). The
  bar fills solid for the hours logged, then hatched for the planned ones,
  so it shows where the week is heading. The target is the default from Settings unless
  the week has its own (kept under the Monday in the week, so it stays with
  its week when the week start changes): typing one on the page sets it for that week only,
  and "Use the default" removes it. 0 means no target. The month totals of
  the months the week touches are shown too.
- **Carrying over** (only when asked): this week and earlier ones offer
  "Add the 8h to next week" when short of the target, or "Take the 3h off
  next week" when over it. It sets the week's own target to the hours
  logged and moves the difference to the next week's target (from its own
  or the default), so the two add up to the same, and nothing is left to
  move. One undo step, with a toast.
- **On the calendar** (and Home's day), each time slot logged is tinted in
  the accent colour with a solid left edge, over the hatched reserved time
  it was planned in: planned is hatched, worked is solid. It's
  see-through, so clicks still create events, and its "Worked" label
  (bottom right) opens its week on the Work page. Hours logged alone have
  no time of day, so they aren't drawn.
- **On Home**, a small card at the bottom right shows today (logged, or
  planned with Log as planned) and the week against its target, with the
  same bar; "edit ↗" opens the Work page.
- Everything is undoable.

### 3.11 Long-term plan (`#/plan`)

The coming months: what each week needs against what you usually do, and when
each project is due.

- **Rows.** A row per project with something left to do, by area. Each week is
  a block as high as the hours the project needs in it, on one scale for all
  rows, with the hours on it; those already in sessions are stronger. Under them are its open tasks with a due date
  (exams as diamonds), which open the task. Beside the name: the hours left,
  the weeks it is behind an even pace from its start to its end, and the tasks
  with no estimate.
- **Weeks.** The top names each week's Monday, with this one marked; every
  other month is shaded. A key says what the marks mean: estimate (the hours
  needed), planned (in sessions), overallocated (over the capacity), task due,
  exam.
- **Hover.** The week is marked all the way down, and a card lists the tasks
  its hours are for, of the project or, on the strip, of all of them: the
  hours each needs in that week, the most first, how much of them is in
  sessions, and the due date if it's in that week. Up to 12 tasks; the rest
  are summed up.
- **Dates.** Drag either end of a row's line to move the project's start (from Monday
  to Monday) or its due date (by days); the weeks and the headline follow as
  you drag, and Undo puts it back. The arrow keys do the same (Shift: the due
  date by a week). A project has no hours before its `startDate`; without one
  it starts the day it was created. The start date is also in the project's
  Details.
- **A week's hours.** Sessions count in their week, done ones with the hours
  they took. The rest of a task's estimate goes to the weeks from this one (or
  the project's start) to its due date (else the project's), so that they are
  as even as they can be with the sessions already there. Overdue work falls
  in this week. A task with neither date is in no week; the row says how many
  hours that is, and takes a date.
- **Capacity** is the hours a week you usually spend: the average of the last
  8 full weeks, or since your first session. Not the free time of 3.2, which
  is every hour not reserved. With nothing checked off yet there is none.
  “How is capacity worked out?” under the headline says so, with the hours of
  each of those weeks and its Monday, which opens the week in the calendar;
  a week with nothing checked off counts as 0h.
  There it can be replaced by your own number (`planCapacity`), and in an
  opened week by that week's own hours and a note, such as “Exams”
  (`weekCapacity`). The notes show under the strip.
- **The load strip**, pinned on top: each week's hours by area and their sum,
  the capacity as a line, what's overallocated hatched. The grip under it makes it taller
  (kept on this device; a double click resets it). The headline says it in
  words.
- **Areas** can be left out of the hours, and of the capacity (kept on this
  device); their rows are dimmed.
- **The sidebar** shows a week, the first one until another is clicked, so
  opening one never moves the plan. The ☰ hides it (kept on this device);
  then, and below 1280px, a clicked week opens over the plan.
- **A week** (`#/plan/<monday>`) opens in it: what's due, the hours by
  project, and a link to the Week page. If it's over capacity, also what can
  wait: up to 3 projects with nothing due within 5 weeks after it, and the
  hours the week gains if they start a week later. One click does that.
- Month (five weeks, each naming the tasks its hours are for), Quarter,
  Semester (at first) or Year; the arrows and `j` / `k` move by four
  weeks, never before this one.
- **Phone**: the weeks as a list, each with its hours, capacity and what's
  due, opening to its hours by project.

### 3.12 Session timer

For writing down what was done when, without stopping to type it: **Start
timer** in the header of every page, or `s`, starts one at once. It's saved
with the rest of the data, so it survives a reload and can be stopped on
another device.

- **While it runs**, the header shows how long and what for, and ■ (or `s`)
  stops it. A click on it opens its card: what it's for, when it started, and
  “it ended earlier” for one stopped too late.
- **What it's for**, then or any time later: a **task** (the ones planned for
  that day first), an **event**, **reserved** time or **work** (the work log).
- **Stopping it** puts the time in the calendar, from the minute it started
  to the minute it ended; under a minute saves nothing. For a task it's a
  done session with those hours: the one planned for that task that day if
  it's still open, otherwise a new one. At midnight it's split in two.
- **Not said yet**: it's an event called “Timed session”, and the header
  counts them (“2 to assign”) until each is given a task, a title or another
  kind there, or in its own card in the calendar.
- After 12 hours (`TIMER_FORGOTTEN_HOURS`) it was probably forgotten:
  stopping it asks when it ended.
- There's one timer at a time. If two devices each started one before they
  synced, both are kept, and the card lists the other.

## 4. Integrations (v2)

### 4.1 Google Calendar (personal account only)

**Today: read-only (v1.4).** Deliberately, so we see how it works before
asking for write access.
- **Scopes:** only `calendar.events.readonly` and
  `calendar.calendarlist.readonly` (least privilege). Sign-in fails with an
  explanation if either is unticked on the consent screen. Sign-out revokes
  the token.
- **Calls:** GET only. Events per visible range (`singleEvents=true`, all
  pages), cached for 5 minutes and refreshed when the window regains focus.
- **Display:** Google's colours are preserved (event colour, else the
  calendar's), with readable text on each. Clicking opens a read-only card
  (sanitized description, location, link to edit in Google Calendar).
- **Declined invitations** are shown outlined and struck through, and never
  count as busy. Events the organiser cancelled never arrive.
- **Capacity:** busy Google events reduce the day's capacity like local
  events. "Free", all-day and working-location
  entries don't count.
- **Errors** are explained in plain language (API not enabled, no access,
  not found, rate limited, offline…) with a link to fix them where Google
  gives one, and a Retry button. Rate limits and server errors are retried
  3 times with backoff. One failing calendar doesn't hide the others.
- **Google Tasks** (off until turned on: Settings → Google Calendar, or
  "Show Google Tasks…" in the calendar's sidebar). Tasks with a due date,
  from every list, show on their day in the all-day row and month cells,
  next to the app's own deadlines: a circle, ticked and struck through once
  done. Clicking one opens a read-only card (due date, notes, list, a link
  to it in Google Tasks). The sidebar's "Tasks" layer hides them.
  - **Scope:** `tasks.readonly`, asked for only while they're shown (like
    `drive.file` for sync), so connecting the calendar never asks for it. If
    it's refused, they stay hidden and the rest keeps working. GET only.
  - **On or off is kept in the data** (Settings, `google_tasks`), so it
    lasts across reloads and syncs to other devices; Undo and Import change
    it like any setting. A device that gets them turned on from elsewhere
    doesn't open Google's popup by itself: it asks for their access at its
    next sign-in, and until then Settings and the calendar's sidebar say
    "Google Tasks are on, but this session can't read them yet" with **sign
    in again**. (Before, it was kept on the device and lost on reload.)
  - **Due dates** are dates only (Google keeps no time of day), taken as
    they are, not moved by the time zone. Undated tasks aren't shown.
  - Fetched per visible range like events (5 minutes fresh, Refresh
    reloads them); the Cloud project needs the Google Tasks API enabled.

**Later (v2): two-way.**
- Create and edit events (the local events become Google events).
- **Time blocks.** Optionally mirror allocations as events in a dedicated
  "Study/Projects" calendar.
- **Assignment deadlines in their own calendar.** Every task of kind
  Assignment with a due date is an all-day event on its due date in the
  calendar set in Settings → Google Calendar. Off until turned on there.
  - **Kept in step:** a new due date moves the event, and a new title
    renames it. Clearing the due date, changing the kind or deleting the
    task removes the event. A done assignment's event stays, marked ✓, as
    its due chip stays on the app's calendar.
  - **One way:** the app writes these events and never reads changes back.
    An edit made in Google is overwritten.
  - **Least privilege:** `calendar.app.created` lets the app make its own
    secondary calendars and change events only on them; it can't see or
    change any other calendar. The scope is asked for only when this is
    turned on, like `drive.file` for sync (4.3). So "the calendar set in
    Settings" is one the app created there (**Create calendar**, named
    "Deadlines" by default). Writing into an existing calendar would need
    `calendar.events`, which can change every calendar, so it isn't
    offered.
  - **No duplicates across devices:** each event carries its task's id (a
    private extended property). A device brings the calendar in step by
    listing it, adding what's missing, updating what changed and removing
    the rest, so nothing has to remember which event is which. Only devices
    signed in with that permission write; the others leave it alone.
- Work (corp) calendar is out of scope because the corp account blocks
  third-party OAuth apps.

### 4.2 USOSWeb timetable ✅
- **Source** (Settings → USOS timetable): one of the user's Google calendars
  (a USOS iCal feed subscribed in Google Calendar, which Google refreshes
  every ~8–24h), or a direct iCal link (`https` only, fetched without cookies
  or referrer; it needs USOS to allow cross-site requests). "Check" lists the
  courses found, with their class types.
- **Event titles** look like `<TYPE> - <course title>`, e.g.
  `WYK - Implementacja systemów operacyjnych`, `LAB - Programowanie
  mikrokontrolerów`, `CW - Złożoność obliczeniowa`,
  `SEM-MGR - Dane, strumienie, rozpraszanie`. The type is split off first;
  other events in the calendar are ignored.
- **Per project** (a university course): a course pattern, a case-insensitive
  regular expression matched against the **course title only**, never the
  type. The panel shows which timetable courses it matches.
- **One class item per class meeting** (lectures, labs, tutorials…), titled
  "WYK · Wed 14 Oct, 10:15", with `heldOn` = the class date and the time and
  room in its notes. Its estimate is the class's length, and it is planned
  like the class itself: a session on the class's day, at its start time,
  for its length, unless it's left off the calendar in the review. Classes
  from about a semester back to half a year ahead are considered.
- **Reviewed, never silent:** "N new classes from USOS · Review" on Home and
  in the course's project panel opens a list, all ticked. Ticked classes
  become tasks; unticked ones are skipped. Each class also has an "on
  calendar" tick (all on by default), and the class types above the list
  (e.g. WYK, CW) set it for every class of that type in this review; this
  choice isn't remembered. A project with groups gets a group picker in its
  section of the list: its classes go into that group, and the choice is
  remembered for its next import (also by the curriculum import), starting
  at "No group". Skipped classes are remembered (by
  iCal UID + start, the same from either source) and not offered again, until
  "Show skipped classes again" in Settings. Imported ones are known by their
  task: deleting it, or its project, offers the class again (e.g. to import it
  into another project). "Not now" leaves them for later. One undo step.

### 4.3 Google Drive sync ✅

Use the dashboard on several devices. Turned on per device in Settings →
Google Drive sync.

- **Storage.** One file, `personal-dashboard.binpb` (protobuf binary), created by the app and
  found again by an app property (so renaming it is fine). Every device keeps
  its own copy in IndexedDB, so the app works offline; the sync base (the
  file's id and version, and the data at the last sync) is stored with it,
  in the same transaction as the data.
- **Duplicate files.** If there are ever several (two first syncs at once, a
  search lagging behind a new file), every sync merges them into the oldest
  (like **Merge both**, with conflicts offered for review) and trashes the
  others, noting which file each went into: a device that was on one of them
  carries on with the oldest, keeping its edits. Nothing is merged or trashed
  while one of them can't be read.
- **Readable copy.** After every upload the app also writes
  `personal-dashboard.json` (protobuf's JSON form, with its own app property),
  for the user to read if the app breaks. The app never reads it; failing to
  write it doesn't fail the sync.
- **Permission.** `drive.file` only, requested when sync is turned on (the
  calendar sign-in alone never asks for it, and sync alone never asks for the
  calendar's scopes). If it's refused, the calendar keeps working and sync
  stays off; with neither on, the app gives its access back.
- **When.** A few seconds after an edit, when coming back to the tab or back
  online, every two minutes while the tab is visible, and with **Sync now**.
  Without a valid token (sessions last an hour) sync waits; Settings offers
  **Connect**.
- **How.** Only this device changed → upload. Only Drive changed → take
  Drive's data. Both → a three-way merge against the base: record by record
  and field by field, so edits to different fields of the same task on two
  devices both survive. A list's order (areas, a project's groups) merges
  the same way: a reorder made on one device only is kept, even when the
  other changed records in the same list; if both reordered it, this
  device's order wins. If both changed the same field, this device's value
  wins for now and the toast offers **Review**: a dialog lists each conflict
  (record, field, both values) with this device's or the other device's
  version to pick, and applying it never overwrites a value edited since (it
  can be undone). Until then a button in the header (and a line in
  Settings) shows how many are waiting and opens the review. An edit wins over a
  deletion, also one that took its parent along (an edited task brings back
  its deleted project, listed for review too); other records whose parent was
  deleted are dropped. Edits made during a sync are merged in too.
- **First sync on a device.** A blank device takes Drive's data. Blank is as
  installed, apart from settings picked from a list (the week's first day).
  A device with different data asks: **Use Drive's data** or **Merge both**
  (with an export offered first). The same goes for a sync file the device
  hasn't synced with (another Google account's, or one remade on another
  device): it shares no history with this device's data.
- **Safety.** Data from Drive that this version can't read is never
  overwritten. Replacing all data (import, sample data, reset) warns that it
  reaches the other devices. Drive v3 has no conditional writes, so a write
  from another device in the moment between our version check and our upload
  would be overwritten (Drive's revision history keeps it).

## 5. Roadmap

- **v1 — local UI.** ✅ Areas, projects and items; pane view with rings; week
  grid with split allocations, capacity and the overdue tray; project log and
  overview doc; JSON export/import.
- **v1.1 — iteration 2.** ✅ Performance pass; home page; calendar view with
  local events and time blocks; task overlay; projects side panel; week
  picker; light mode.
- **v1.2 — iteration 3.** ✅
  - Calendar: Google-Calendar-style interactions (drag-select, floating
    editor, resize), sidebar mini month and layers, Day / 3-day / Week / Month
    views, all-day events.
  - Inter font, and styled dropdowns, date and time pickers throughout.
  - Resizable projects split; editable log entries; three task statuses.
  - Inferred, versioned capacity; reserved time.
- **v1.3 — keyboard shortcuts.** ✅ See 5.1. Includes undo (5.1).
- **v1.4 — Google Calendar, read-only.** ✅ See 4.1.
- **v1.5 — quality and polish.** ✅
  - Lint (Google's TypeScript style), formatting, CI checks on every pull
    request, deploys from `main` only (see 6).
  - Drag preview, compact short events, movable create card, collapsible
    all-day row, cards that stay on screen, `h` / `l` tab switching.
  - Performance: fewer re-renders (opening a card no longer re-renders the
    calendar; memoized form widgets), and Projects, Settings and the
    Markdown renderer load separately.
  - Phone layout fixes (see Devices in 1).
- **v1.6 — USOS timetable import.** ✅ See 4.2.
- **v2 — Google.** ✅ Drive sync (4.3). Still to come: Calendar two-way (the
  local events become Google events, time blocks go to a "Study/Projects"
  calendar, and assignment deadlines to a calendar of their own, see 4.1),
  Google events in the week journal's day boxes (3.2).
- **Next — UX rework (TODO).** Make Home the place where planning happens,
  cutting the counts in 3.9. Ideas, each a small change of its own:
  - A "To plan" backlog on Home with a **Plan ▾** menu (Today / Tomorrow /
    date) and dragging onto Home's calendar: planning 2 clicks or 1 drag
    (phone 2), time-blocking 1.
  - One-click status pill on rows (To do → In progress → Done): 1.
  - Today's day note on Home: 2.
  - "Add log note" on the toast after checking off a session: 3.
  - Quick add from any page (`n` or a header "+"), understanding text such
    as `Problem set 3 #OS due fri ~2h`: 3.
  - A "Reconnect Google" chip in the header on every page: 1.
  - Phone: "→ Today / → Tomorrow" on missed sessions, focus the event title,
    a month picker in the Calendar title, a floating "+", a bigger tap target
    on short events, calendar layers reachable.
  - Keyboard: start the selection on today's first planned row; let the `c`
    card take text like `15:00 Gym tomorrow`; arrow keys in the mini month.
- **TODO — own subdomain.** Move the app from the shared `wps0.github.io`
  origin to its own custom subdomain (a verified Pages custom domain with
  Enforce HTTPS), and authorise only that origin in the OAuth client. Until
  then it must stay the account's only Pages site (see 6). Moving changes the
  origin, so each device starts empty there: sync from Drive, or export first.
- ✅ **Suggested scheduling:** a backward-from-deadline spread, per task
  (3.5).
- **Later.** Timers,
  more card metrics (at-risk indicator, hours this week, backlog count),
  search, multi-day all-day events drawn as one spanning bar.
- **Long-term.**
  - Moodle integration: deadlines from Moodle's calendar export, read like
    the USOS timetable (through Google Calendar), as assignment tasks after
    a review; not the web-service API, whose token isn't read-only.
    Research and plan in `docs/moodle.md`.
  - ✅ Curriculum import: turn a course description pasted from USOS into
    class items, with Google Gemini doing the extraction (see 5.2).
  - Phone app (React Native, Expo), alongside the PWA: a home-screen widget,
    reminders and longer Google sessions, sharing the model, store and sync
    with the web app. Design and open questions in `docs/phone_app.md`.
  - RSS feed client: a reader pane for course, blog and release feeds.
    Fetching feeds needs a CORS proxy or a small backend, which this
    serverless app avoids today, so it needs a design decision first.
- **Planned.** Class photos (5.3) and tasks from a prompt (5.4).
- **Climbing log** ✅: a separate app in this repository (`/climb/`), for
  bouldering at gyms and on boards, on a phone, linked from the dashboard
  and back (only linked: its data is kept apart, on the device and on
  Drive). Design in `docs/climbing.md`.

### 5.1 Keyboard shortcuts ✅

Shortcuts follow Google Calendar wherever an equivalent exists. Single-key
shortcuts are off while typing in a field and while a popover or dialog is
open. Ctrl/Cmd combinations are left to the browser, except undo and redo.
Press `?` in the app (or the keyboard icon in the header) for the list.

| Keys | Action |
|---|---|
| `j` / `n`, `k` / `p` | Next / previous period: a day on Home, a week in the journal, the current view's period in the calendar |
| `t` | Today |
| `g` | Go to date (mini-month dialog) |
| `1`–`7` | Home / Projects / Calendar / Week (journal) / Plan / Work / Settings |
| `h` / `l` | Previous / next tab, wrapping around (like vim's `gT` / `gt`) |
| `d` / `x` / `w` / `m` | Calendar Day / 3 days / Week / Month (opens the calendar from other pages) |
| `c` | Create an event at the next full hour. With a project open, focus its "new item" field instead. From the journal or settings, open the calendar with the draft. |
| `↑ ↓ ← →` | Move the selection to the nearest block in that direction (spatial: works in grids, the journal, the backlog and lists) |
| `e` / `Enter` | Open the selected block (event editor or task overlay) |
| `Space` | Toggle the selected session done |
| `Delete` / `Backspace` | Delete the selected event, remove the session, or delete the item (with Undo). The selection moves to a neighbour. |
| `Ctrl+Z` | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo (`Cmd+Shift+Z` on a Mac) |
| `Esc` | Close the popover or dialog, then the side panel |
| `?` | Shortcut help |

**Decisions**
- **Selection is keyboard focus.** Blocks carry `data-block`. The focused
  block gets a strong ring, and arrow keys pick the nearest block on screen
  in that direction.
- **Redo** brings back what was undone, step by step, until something else
  changes. Like undo, it never drops a change it didn't record.
- **Undo history** (up to 50 steps) covers creating, deleting, completing,
  moving, resizing, scheduling and ticking off, and a task's status, project,
  dates and estimate. Direct manipulation is
  recorded quietly, without a toast. A step only undoes while the data is
  exactly what it left behind, so several Ctrl+Z presses walk back in order,
  and undo never drops a change it didn't record. So every change made in the
  app is recorded, settings and text too; only what comes from sync, an import
  or a reset isn't. While you type, Ctrl+Z is the field's own undo; once
  you've left it, it takes back what was typed there in one go (up to a pause
  of 30 s, `UNDO_TYPING_PAUSE_MS`). Typing doesn't bring up the undo bar.
- **Later:** redo (Ctrl+Shift+Z), `/` search, and keyboard dragging (dnd-kit's
  keyboard sensor).

### 5.2 Curriculum import ✅

Paste a course description, for example the "Pełny opis" section from USOS,
and get one item per lecture or topic, with the original wording kept.
Sample inputs and the output we expect from them live in
`docs/curriculum-import/` and double as evaluation fixtures.

**Flow**
1. In the project panel: Details → **Import curriculum…** → paste the text (any
   language; the examples are Polish). Without an API key the dialog links
   to Settings → Gemini.
2. The app calls the Gemini API with the prompt and response schema below.
3. **Review screen** before anything is created:
   - an editable table of topics;
   - the model's warnings;
   - every correction the model reports;
   - a "not verbatim" flag on any title or description that isn't found in
     the pasted text (whitespace-insensitive). This catches paraphrasing.
4. Choose the granularity:
   - **one item per topic** (e.g. "Pisanie prac naukowych"), or
   - **one item per lecture number** ("5. Pisanie prac naukowych", …). A
     lecture listed under several topics becomes one item titled with both
     ("8. Pisanie prac naukowych / Etyka"). This is the default when every
     topic has lecture numbers.
5. The import creates `kind: 'class'` items with the title above, notes =
   description, and an estimate (1.5 h by default, editable), in the group
   picked on the review screen when the project has groups (the one last
   imported into by default, as for USOS).
   It can be undone in one step. `courseNotes`, if ticked, is appended to the
   project's description under "Course notes".

**Gemini call**
- Endpoint: `models/<model>:streamGenerateContent` (the answer streamed, so
  the dialog can show how far it got), with a current Gemini Flash model
  that is configurable in Settings.
- Use structured output: `responseMimeType: 'application/json'` plus a
  `responseSchema`.
- Temperature 0.
- API key: entered by the user in Settings → Gemini and stored only in that
  browser's localStorage, never in the app data, so it isn't exported or
  synced. It is sent in the `x-goog-api-key` header, not the URL. The API
  accepts browser (CORS) requests, so no proxy is needed.
- The pasted text is sent to Google. Say so in the import dialog.
- **Request status**: while it runs, the dialog shows its stages in a row,
  the current one with a spinner: *Loading the client* (the Gen AI SDK, the
  first time only), *Gemini is thinking* with the seconds so far (usually
  most of the wait), *Receiving the answer* with the topics so far ("3
  topics so far", counted by their `title` fields in the partial JSON), and
  *Checking it*. An error replaces them. The prompt dialog (5.4) shows the
  same, counting tasks, also for a revision.

Response schema:

```json
{
  "topics": [{ "title": "string", "description": "string", "lectureFrom": "integer|null", "lectureTo": "integer|null" }],
  "courseNotes": "string",
  "warnings": ["string"],
  "corrections": [{ "from": "string", "to": "string" }]
}
```

System instruction (draft):

> You extract the lecture plan from a university course description. Return
> JSON that matches the schema.
>
> 1. Extract only the lectures or topics of the syllabus: numbered lists, or
>    headings like "Wykłady 5–8: …". Do not create topics from the course goals,
>    the schedule or the assessment rules.
> 2. Preserve the original wording and language **verbatim**. Do not
>    translate, paraphrase, summarise, shorten or reorder. You may only fix
>    obvious typos, capitalisation at the start of a sentence, and broken
>    whitespace or line breaks.
> 3. `title`: the topic heading without its numbering prefix ("Wykłady 1-4:",
>    "3."). `description`: the text that belongs to that topic, verbatim,
>    joined into one paragraph. Use an empty string if there is none. Never
>    invent a description.
> 4. `lectureFrom` / `lectureTo`: the lecture numbers if they are stated (both
>    the same for a single lecture), otherwise null. Keep ranges exactly as
>    written, even if they overlap or leave gaps.
> 5. `courseNotes`: verbatim sentences about scheduling that matter for
>    planning (how often lectures happen, whether the order may change), or an
>    empty string.
> 6. `warnings`: overlapping or missing lecture numbers, ambiguous structure,
>    or a note that the order may change.
> 7. `corrections`: every change you made to the original text, as `from` /
>    `to` pairs.

**What the examples exercise**
- Example 1 has topic blocks over ranges of lectures that overlap: lecture 8
  is in 5–8 and 8–9, and lecture 9 is in 8–9 and 9–10. It also mixes `-` and
  `–` in the ranges.
- Example 2 has a goal and schedule preamble that must not become topics, 17
  numbered single lectures with no description, and one capitalisation fix.

**Testing.** A unit test feeds the fixtures through the response validation
and the "not verbatim" check. An opt-in live evaluation (run with an API key)
compares Gemini's output against the `*.expected.json` files.

**Open questions**
- **Linking to the USOS timetable.** Should imported lectures be matched to
  USOS timetable events in order, so each gets its `heldOn` date
  automatically?

### 5.3 Class photos (planned)

Agreed design; not built yet.

Photos of the board or slides, attached to a course (any project). Android
only: in Chrome and the installed app. iPhone isn't supported.

**Storage: Google Drive only**
- Photos need Drive sync connected. They use the same `drive.file`
  permission, so nothing new is asked for. Without Drive, the Photos tab
  offers **Connect**.
- **Layout:** `Dashboard photos / <project id> / <photo id>.jpg`, with
  thumbnails in `Dashboard photos / <project id> / thumbnails / <photo id>.jpg`.
  The project id is the project's UUID, which never changes, so renaming a
  course keeps its folder. Folders and files are found by app properties,
  not by name.
- **As taken:** photos are uploaded full size, with all their metadata,
  location included. Large ones use Drive's resumable upload.
- **Thumbnails:** about 400 px JPEGs, made on the phone and uploaded next to
  the photos.
- **No copy on the device:** thumbnails and photos are fetched from Drive
  when shown and dropped afterwards.
- **Per-photo details** (when it was taken, the caption, the transcript)
  live on the Drive file itself (app properties and description), not in
  the app data. The data model doesn't change: a course's photos are the
  files in its folder. (Agreed.) So everything about photos, even a
  course's photo count, needs a connection; offline, the Photos tab says
  so.

**Adding photos:** only photos already taken, picked from the phone's
gallery. The app doesn't take photos itself.
- **Add photos** (on Home, and in a course's Photos tab) picks many photos
  at once.
- Each is matched to the course whose class was on when it was taken (from
  the USOS timetable or the class's session on the calendar). The photo's
  own time is used, or the file's.
- A review comes first: "12 → Operating Systems, 8 → Networks, 3
  unmatched". You pick a course for the unmatched ones; from a course's
  tab, they start in that course.
- Nothing is uploaded before you confirm. The photos stay in the gallery,
  so an upload interrupted by a lost connection can just be retried.
- **Android share sheet:** the installed app is a share target, so Gallery →
  Share → Dashboard opens the same review.

**Viewing**
- A **Photos** tab in the project panel, next to Items, Description and
  Log: thumbnails by day, newest first.
- Clicking one opens a full-screen viewer: swipe or arrow keys, caption,
  and delete with Undo. Deleting moves the file to Drive's trash, and Undo
  restores it.

**Gemini transcription**
- **Transcribe** on a photo sends it to Gemini (the key and model from 5.2).
  It returns the board or slide as Markdown, with formulas as LaTeX.
- The text is shown under the photo, editable, and saved as the photo's
  description in Drive. **Add to course notes** appends it to the project's
  description under a dated heading.
- It runs only when clicked, and the dialog says the photo goes to Google.

**Export**
- **Export with photos** (Settings): a ZIP with the data file and every
  photo, laid out as in Drive, plus an index naming the course of each
  project id.
- **Download photos** (a course's Photos tab): a ZIP of that course's
  photos.
- Both download from Drive, so they need a connection. Android can't stream
  a download to disk, so a large export comes in parts.

**Security:** no new Google permission. The page's content policy allows
`blob:` images. Photos go only to Drive, and to Gemini when transcribing.

**Not now:** taking photos in the app, shrinking photos or removing their
location, a copy on the device, iPhone, attaching photos to tasks, PDF export. Other files (e.g.
PDF slides) maybe later.

### 5.4 Tasks from a prompt ✅

A general form of the curriculum import (5.2).

1. In the project panel: Details → **From a prompt…** opens a dialog.
2. You say what you want ("one task per lecture below, 2h each, due the day
   before the next one", "the problem sets in this list, due Fridays") and
   paste any material: a curriculum, a list of lectures, an assignment
   schedule (optional).
3. Two ways to get the tasks, as tabs (the last one used is remembered on
   the device; without a Gemini key it starts on the first):
   - **Any AI chat (copy & paste):** **Copy the prompt** copies a complete
     prompt for ChatGPT, Claude, Gemini or any chat: the same rules Gemini
     gets, the JSON format spelled out with an example (there's no schema to
     enforce it), today, the project and its groups, and the request and
     material (without a request, it asks the AI to wait for one, so it can
     be written in the chat). "see the prompt" shows it, to copy by hand
     where the clipboard isn't allowed. Then paste the AI's answer and
     **Review tasks**. The answer may be in a code block or have words
     around it; a bare list is taken as the tasks; anything else gets a
     plain message ("There's no JSON in what's pasted…"). Nothing is sent
     from the app. Changes are asked for in the chat, and its new answer
     pasted again (Back).
   - **Gemini (built in):** as before, the request and material go to
     Gemini, which returns the tasks as structured JSON.

   Either way the answer is the same: title, kind (CLASS, ASSIGNMENT, EXAM,
   TASK, OTHER), due date, estimate, group (one of the project's, by name)
   and notes, plus warnings. The message gives today's date and weekday (for
   relative dates), the project's name and its groups.
4. **Review**: every task as a row to edit (title, kind, due date, estimate,
   group, notes) or untick, with the warnings above. With Gemini, **Ask for
   changes** in words ("estimates 1h", "drop the labs"): the ticked tasks,
   as edited, go along with the change, and the whole revised list comes
   back.
5. **Add N tasks** adds them in one undoable step; nothing is added before.

The answer is checked and tidied: an unknown kind is a task, a date that
isn't one or an estimate over 40 h is dropped, a group the project doesn't
have is none, and an answer with more than 200 tasks
(`PROMPT_TASKS_MAX`) is cut, with a warning. Same Gemini key, model and
privacy note as 5.2 (the call is shared: `curriculum/gemini.ts`).

## 6. Engineering

- **Code style:** ESLint with the rules of Google's `gts` (Google TypeScript
  style), copied into `eslint.config.js` rather than installed (the package's
  setup tool pulls in a dependency with an unfixed advisory), plus React's
  hooks rules. Two deviations, both documented there: `== null` is allowed
  (as the style guide itself allows), and named function expressions are
  allowed for `memo(function Name…)`. Prettier with gts's settings.
- **Long lists stay quick** (the project panel can hold hundreds of tasks):
  rows are memoized and get only values that compare by value (hours as
  numbers, a stable select callback); dnd-kit's sensors are module
  constants, since new ones redraw every draggable; long tables sit in their
  own layer (`will-change-transform`) and rows have no colour transitions,
  so typing or hovering doesn't repaint the whole list.
- **Hours** are written with their unit, in hours and minutes: "1h 30m",
  "2h", "45m", never "1.5h" or a bare "1.5" (session lengths, estimates,
  capacity, planned and spent hours, targets). Fields show them the same
  way and take "1h 30m", "45m", "1:30" or "1.5", in whole minutes; text
  that isn't a length goes back. Only the Work page's totals are whole hours
  (3.10).
- **Button text:** buttons with a background start with a capital ("Add",
  "Export JSON", "✓ Mark complete"); text-only buttons and links are
  lowercase ("+ group", "edit", "open project ↗").
- **Data schema:** `proto/dashboard/data.proto` (protobuf) describes the
  stored data; `npm run proto:generate` writes the TypeScript for it to
  `src/gen/`. Generated code isn't committed: it is regenerated before every
  `dev`, `build`, `typecheck` and `test` run. The data is stored as protobuf
  binary (`storage/codec.ts`), with protobuf's JSON form beside it as a
  read-only copy for people that the app never reads. Never renumber, retype
  or reuse a field or enum value (mark removed ones `reserved`); code must
  cope with enum values it doesn't know. Adding a field is safe: older
  versions keep fields they don't know when they save. Any change older
  versions can't handle raises `SCHEMA_VERSION`; they refuse such data and ask
  to be updated. A field that can be unset is marked `optional`, message
  fields included (proto3 tracks their presence anyway, so there it only
  documents it); an enum is unset at its `*_UNSPECIFIED` value instead.
  `buf lint` checks the schema's style. The app's records are
  the generated messages: new ones are made with `create()`, which also
  checks that nested records are messages.
- **Changing the data model:** every build must read what the released app
  (`main`) wrote, with the same meaning.
  - **Adding optional fields** that older versions can ignore is the easy
    case: no version change.
  - **A change older versions can't handle** (they would misread or drop
    something) raises `SCHEMA_VERSION` in `storage/codec.ts` by one and adds
    the step from the previous version to `storage/migrations.ts`
    (`MIGRATIONS[n]` upgrades version n to n + 1).
    - Data is upgraded step by step as it's read (`checked()` in the codec),
      which covers this device's copy, the sync base, the file on Drive and
      imports. It's saved in the new version with the next save.
    - Older versions refuse the new data and ask to be updated, instead of
      misreading it.
    - A test fails if a version has no step.
  - **Steps are deterministic:** the same input gives the same output, with
    ids derived from the data, never random or from the clock. This
    device's data, its sync base and the Drive file are upgraded
    separately, and the merge must see what they share as the same.
  - **Fields a step reads stay in the schema,** marked
    `[deprecated = true]`: the app no longer writes them, but data saved
    before the step still has them.
  - **Once no such data should be around,** a separate change deletes those
    fields from the code and marks their numbers and names `reserved`. Old
    exports may still contain them, and the JSON import rejects keys it
    doesn't know, so that change keeps such files importable.
- **Numbers to tune** live in `src/config.ts`: list lengths (backlog,
  missed sessions, Work page weeks), calendar sizes, the Plan sheet's
  lengths and days, suggested sessions, toast and undo lengths,
  save and sync timings, cache times and limits on what's read. Sizes tied
  to a CSS class, the schema version and lookup tables stay next to their
  code.
- **Checks:** `npm run lint`, `format:check`, `proto:lint`, `typecheck`,
  `test`, `build`.
  The **Checks** workflow runs them on every pull request with a read-only
  token and no secrets; it can never deploy.
- **Deploy:** the **Deploy** workflow builds and publishes to GitHub Pages
  only from `main`. The build job can only read; only the deploy job (which
  runs no repository code) can publish. The `github-pages` environment must
  be limited to `main` in the repository settings, since the site's origin
  holds the app's data and is trusted by the Google OAuth client. For the
  same reason this must stay the account's only Pages site: every Pages site
  of an account shares the `<user>.github.io` origin (see the README's Deploy
  section).
- **Changes** go in small, focused pull requests, stacked when they build on
  each other.
