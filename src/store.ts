import {create as createMessage} from '@bufbuild/protobuf';
import {create} from 'zustand';
import * as pb from './gen/dashboard/data_pb';
import type {
  Allocation,
  AppData,
  Area,
  CalendarEvent,
  CalendarView,
  EventInit,
  ISODate,
  Item,
  ItemGroup,
  ItemInit,
  Timer,
  WorkSpan,
  Project,
  UsosSource,
  Weekday,
} from './model/types';
import {
  AREA_COLORS,
  ItemKind,
  ItemStatus,
  ProgressMode,
  emptyData,
} from './model/types';
import {
  withRuleChange,
  type CapacityRule,
  type DayCapacity,
} from './model/capacity';
import {todayISO} from './model/dates';
import {isPick, lastDay, weekOf} from './model/picks';

function uid() {
  return crypto.randomUUID();
}
function now() {
  return new Date().toISOString();
}

interface Actions {
  replaceAll(data: AppData): void;

  addArea(name: string): string;
  updateArea(id: string, patch: Partial<Omit<Area, 'id'>>): void;
  deleteArea(id: string): void;
  /** Moves an area to `index` in the order (where the others are listed). */
  moveArea(id: string, index: number): void;

  addProject(areaId: string, name: string): string;
  updateProject(id: string, patch: Partial<Omit<Project, 'id'>>): void;
  deleteProject(id: string): void;
  addLog(projectId: string, text: string): void;
  updateLog(projectId: string, logId: string, text: string): void;
  deleteLog(projectId: string, logId: string): void;
  /** Returns the new group's id; it goes last. */
  addGroup(projectId: string, name: string): string;
  renameGroup(projectId: string, groupId: string, name: string): void;
  /** Moves a group to `index` in its project's order. */
  moveGroup(projectId: string, groupId: string, index: number): void;
  /** Folds a group away in the item list, or unfolds it; `null` is "No group". */
  setGroupCollapsed(
    projectId: string,
    groupId: string | null,
    collapsed: boolean,
  ): void;
  /** Deletes a group; its items stay, in no group. */
  deleteGroup(projectId: string, groupId: string): void;
  /** Puts items in a group of their project, or in none (`undefined`). */
  moveToGroup(itemIds: string[], groupId: string | undefined): void;

  /** Returns the new items' ids, in order. */
  addItems(projectId: string, items: ItemInit[]): string[];
  /** Moving an item to another project takes it out of its group. */
  updateItem(id: string, patch: Partial<Omit<Item, 'id'>>): void;
  deleteItem(id: string): void;
  deleteItems(ids: string[]): void;

  /** Hours picked for the week of `date` are used up first. */
  addAllocation(
    itemId: string,
    date: ISODate,
    plannedHours: number,
    start?: string,
  ): string;
  updateAllocation(id: string, patch: Partial<Omit<Allocation, 'id'>>): void;
  /** Picks a task for the week starting on `monday`, or adds to its pick. */
  addPick(itemId: string, monday: ISODate, hours: number): void;
  /**
   * Gives `hours` of a pick a day, and a time with `start`; the rest of it
   * keeps waiting for one.
   */
  placePick(id: string, date: ISODate, hours: number, start?: string): void;
  toggleAllocation(id: string): void;
  deleteAllocation(id: string): void;

  addEvent(event: EventInit): string;
  updateEvent(id: string, patch: Partial<Omit<CalendarEvent, 'id'>>): void;
  deleteEvent(id: string): void;
  /** Replaces the events, e.g. after reshaping a repeating one (model/recurrence). */
  setEvents(events: CalendarEvent[]): void;

  setDayNote(date: ISODate, text: string): void;
  setMonthNote(key: string, text: string): void;
  /** Changes the global adjustment from today on (past days keep theirs). */
  changeCapacityRule(patch: Partial<Omit<CapacityRule, 'from'>>): void;
  setDefaultEventMinutes(minutes: number): void;
  setDefaultCalendarView(view: CalendarView): void;
  setWeekStart(day: Weekday): void;
  setUsosSource(source: UsosSource): void;
  /** Remembers class meetings as imported or skipped, so they aren't offered again. */
  markUsosHandled(keys: string[]): void;
  /** Offers the skipped classes again. */
  clearUsosHandled(): void;
  /** Per-day tweak; ignored for past days. `null` resets it. */
  setDayCapacity(
    date: ISODate,
    patch: {delta?: number; override?: number} | null,
  ): void;

  /** Logs a stretch of work; returns its id. */
  addWorkSpan(date: ISODate, start: string, end: string): string;
  /** Logs hours worked on `date` without a time of day. */
  addWorkHours(date: ISODate, hours: number): string;
  updateWorkSpan(
    id: string,
    patch: Partial<Pick<WorkSpan, 'start' | 'end' | 'note' | 'hours'>>,
  ): void;
  deleteWorkSpan(id: string): void;

  /** Starts timing a session, now; returns its id. */
  addTimer(): string;
  updateTimer(id: string, patch: Partial<Omit<Timer, 'id'>>): void;
  deleteTimer(id: string): void;

  /** The default weekly target (0: none) and the label of planned work. */
  setWorkSettings(patch: {workTarget?: number; workLabel?: string}): void;
  /** Shows Google Tasks on the calendar, or stops (see google/tasks_setting.ts). */
  setGoogleTasks(on: boolean): void;
  /** One week's own target (by its Monday); `null` goes back to the default. */
  setWeekWorkTarget(monday: ISODate, hours: number | null): void;
  /** The long-term plan's hours a week; undefined for what's usually spent. */
  setPlanCapacity(hours: number | undefined): void;
  /** A single week's own capacity and note; with neither, the week has none. */
  setWeekCapacity(
    monday: ISODate,
    patch: {hours?: number | undefined; note?: string},
  ): void;
}

interface State extends Actions {
  data: AppData;
}

/** `days` with `date`'s entry patched; an entry left with nothing set is dropped. */
function withDay(
  days: Record<ISODate, DayCapacity>,
  date: ISODate,
  patch: Partial<Pick<DayCapacity, 'delta' | 'override'>>,
): Record<ISODate, DayCapacity> {
  const old = days[date];
  const day = createMessage(pb.DayCapacitySchema, {
    delta: old?.delta,
    override: old?.override,
    ...patch,
  });
  const next = {...days};
  if (day.delta === undefined && day.override === undefined) delete next[date];
  else next[date] = day;
  return next;
}

/** The sessions once `hours` of what's picked of a task that week have a day. */
function withoutPicked(
  allocations: Allocation[],
  itemId: string,
  date: ISODate,
  hours: number,
): Allocation[] {
  const end = lastDay(weekOf(date));
  let left = hours;
  return allocations.flatMap(a => {
    if (left <= 0 || a.itemId !== itemId || a.date !== end || !isPick(a))
      return [a];
    const rest = a.plannedHours - left;
    left -= a.plannedHours;
    // In whole minutes, as lengths are.
    return Math.round(rest * 60) > 0 ? [{...a, plannedHours: rest}] : [];
  });
}

export const useStore = create<State>()((set, get) => {
  const update = (fn: (d: AppData) => Partial<AppData>) =>
    set(s => ({data: {...s.data, ...fn(s.data)}}));
  const patchById = <T extends {id: string}>(
    list: T[],
    id: string,
    patch: Partial<NoInfer<T>>,
  ) => list.map(x => (x.id === id ? {...x, ...patch} : x));

  const patchGroups = (
    d: AppData,
    projectId: string,
    fn: (groups: ItemGroup[]) => ItemGroup[],
  ) => ({
    projects: d.projects.map(p =>
      p.id === projectId ? {...p, groups: fn(p.groups)} : p,
    ),
  });

  // Cascading deletes: area → projects → items → allocations.
  const withoutItems = (d: AppData, itemIds: Set<string>) => ({
    items: d.items.filter(i => !itemIds.has(i.id)),
    allocations: d.allocations.filter(a => !itemIds.has(a.itemId)),
  });
  const withoutProjects = (d: AppData, projectIds: Set<string>) => ({
    projects: d.projects.filter(p => !projectIds.has(p.id)),
    ...withoutItems(
      d,
      new Set(d.items.filter(i => projectIds.has(i.projectId)).map(i => i.id)),
    ),
  });

  return {
    data: emptyData(),

    replaceAll: data => set({data}),

    addArea: name => {
      const id = uid();
      update(d => ({
        areas: [
          ...d.areas,
          createMessage(pb.AreaSchema, {
            id,
            name,
            color: AREA_COLORS[d.areas.length % AREA_COLORS.length],
          }),
        ],
      }));
      return id;
    },
    updateArea: (id, patch) =>
      update(d => ({areas: patchById(d.areas, id, patch)})),
    moveArea: (id, index) =>
      update(d => {
        const a = d.areas.find(x => x.id === id);
        if (!a) return {};
        const rest = d.areas.filter(x => x !== a);
        rest.splice(Math.max(0, Math.min(index, rest.length)), 0, a);
        return {areas: rest};
      }),
    deleteArea: id =>
      update(d => ({
        areas: d.areas.filter(a => a.id !== id),
        ...withoutProjects(
          d,
          new Set(d.projects.filter(p => p.areaId === id).map(p => p.id)),
        ),
      })),

    addProject: (areaId, name) => {
      const id = uid();
      const project = createMessage(pb.ProjectSchema, {
        id,
        areaId,
        name,
        // New projects count hours; older ones keep the mode they were made with.
        progressMode: ProgressMode.HOURS,
        createdAt: now(),
      });
      update(d => ({projects: [...d.projects, project]}));
      return id;
    },
    updateProject: (id, patch) =>
      update(d => ({projects: patchById(d.projects, id, patch)})),
    deleteProject: id => update(d => withoutProjects(d, new Set([id]))),
    addLog: (projectId, text) => {
      const p = get().data.projects.find(x => x.id === projectId);
      if (!p) return;
      get().updateProject(projectId, {
        log: [
          createMessage(pb.LogEntrySchema, {id: uid(), at: now(), text}),
          ...p.log,
        ],
      });
    },
    updateLog: (projectId, logId, text) => {
      const p = get().data.projects.find(x => x.id === projectId);
      if (!p) return;
      get().updateProject(projectId, {
        log: p.log.map(l =>
          l.id === logId ? {...l, text, editedAt: now()} : l,
        ),
      });
    },
    deleteLog: (projectId, logId) => {
      const p = get().data.projects.find(x => x.id === projectId);
      if (!p) return;
      get().updateProject(projectId, {log: p.log.filter(l => l.id !== logId)});
    },
    addGroup: (projectId, name) => {
      const id = uid();
      update(d =>
        patchGroups(d, projectId, gs => [
          ...gs,
          createMessage(pb.ItemGroupSchema, {id, name}),
        ]),
      );
      return id;
    },
    renameGroup: (projectId, groupId, name) =>
      update(d =>
        patchGroups(d, projectId, gs => patchById(gs, groupId, {name})),
      ),
    moveGroup: (projectId, groupId, index) =>
      update(d =>
        patchGroups(d, projectId, gs => {
          const g = gs.find(x => x.id === groupId);
          if (!g) return gs;
          const rest = gs.filter(x => x !== g);
          rest.splice(Math.max(0, Math.min(index, rest.length)), 0, g);
          return rest;
        }),
      ),
    setGroupCollapsed: (projectId, groupId, collapsed) => {
      if (groupId === null)
        get().updateProject(projectId, {ungroupedCollapsed: collapsed});
      else
        update(d =>
          patchGroups(d, projectId, gs => patchById(gs, groupId, {collapsed})),
        );
    },
    deleteGroup: (projectId, groupId) =>
      update(d => ({
        ...patchGroups(d, projectId, gs => gs.filter(g => g.id !== groupId)),
        items: d.items.map(i =>
          i.projectId === projectId && i.groupId === groupId
            ? {...i, groupId: undefined}
            : i,
        ),
      })),
    moveToGroup: (itemIds, groupId) =>
      update(d => {
        const ids = new Set(itemIds);
        // Only into a group of the item's own project.
        const owner = d.projects.find(p =>
          p.groups.some(g => g.id === groupId),
        );
        const fits = (i: Item) =>
          groupId === undefined || i.projectId === owner?.id;
        return {
          items: d.items.map(i =>
            ids.has(i.id) && i.groupId !== groupId && fits(i)
              ? {...i, groupId}
              : i,
          ),
        };
      }),

    addItems: (projectId, items) => {
      const ids = items.map(() => uid());
      update(d => ({
        items: [
          ...d.items,
          ...items.map((i, k) =>
            createMessage(pb.ItemSchema, {
              kind: ItemKind.TASK,
              title: 'Untitled',
              status: ItemStatus.TODO,
              createdAt: now(),
              ...i,
              id: ids[k],
              projectId,
            }),
          ),
        ],
      }));
      return ids;
    },
    updateItem: (id, patch) =>
      update(d => ({
        items: d.items.map(i =>
          i.id !== id
            ? i
            : patch.projectId && patch.projectId !== i.projectId
              ? {...i, groupId: undefined, ...patch}
              : {...i, ...patch},
        ),
      })),
    deleteItem: id => update(d => withoutItems(d, new Set([id]))),
    deleteItems: ids => update(d => withoutItems(d, new Set(ids))),

    addAllocation: (itemId, date, plannedHours, start) => {
      const id = uid();
      update(d => ({
        allocations: [
          ...withoutPicked(d.allocations, itemId, date, plannedHours),
          createMessage(pb.AllocationSchema, {
            id,
            itemId,
            date,
            plannedHours,
            start,
          }),
        ],
      }));
      return id;
    },
    addPick: (itemId, monday, hours) =>
      update(d => {
        const date = lastDay(monday);
        const pick = d.allocations.find(
          a => a.itemId === itemId && a.date === date && isPick(a),
        );
        if (pick)
          return {
            allocations: patchById(d.allocations, pick.id, {
              plannedHours: pick.plannedHours + hours,
            }),
          };
        return {
          allocations: [
            ...d.allocations,
            createMessage(pb.AllocationSchema, {
              id: uid(),
              itemId,
              date,
              plannedHours: hours,
              forWeek: true,
            }),
          ],
        };
      }),
    updateAllocation: (id, patch) =>
      update(d => ({
        allocations: patchById(
          d.allocations,
          id,
          // A pick with a day or a time is a session like any other.
          'date' in patch || patch.start
            ? {...patch, forWeek: undefined}
            : patch,
        ),
      })),
    placePick: (id, date, hours, start) =>
      update(d => {
        const pick = d.allocations.find(a => a.id === id);
        if (!pick) return {};
        const rest = pick.plannedHours - hours;
        if (Math.round(rest * 60) <= 0)
          return {
            allocations: patchById(d.allocations, id, {
              date,
              start,
              plannedHours: hours,
              forWeek: undefined,
            }),
          };
        return {
          allocations: [
            ...patchById(d.allocations, id, {plannedHours: rest}),
            createMessage(pb.AllocationSchema, {
              id: uid(),
              itemId: pick.itemId,
              date,
              plannedHours: hours,
              start,
            }),
          ],
        };
      }),
    toggleAllocation: id =>
      update(d => ({
        allocations: d.allocations.map(a =>
          a.id !== id
            ? a
            : a.done
              ? {...a, done: false, actualHours: undefined}
              : {
                  ...a,
                  done: true,
                  actualHours: a.plannedHours,
                  // A pick was done on the day it's ticked off, in its week.
                  ...(isPick(a) && {
                    date:
                      weekOf(todayISO()) === weekOf(a.date)
                        ? todayISO()
                        : a.date,
                    forWeek: undefined,
                  }),
                },
        ),
      })),
    deleteAllocation: id =>
      update(d => ({allocations: d.allocations.filter(a => a.id !== id)})),

    addEvent: event => {
      const id = uid();
      update(d => ({
        events: [
          ...d.events,
          createMessage(pb.CalendarEventSchema, {...event, id}),
        ],
      }));
      return id;
    },
    updateEvent: (id, patch) =>
      update(d => ({events: patchById(d.events, id, patch)})),
    deleteEvent: id =>
      update(d => ({events: d.events.filter(e => e.id !== id)})),
    setEvents: events => update(() => ({events})),

    setDayNote: (date, text) =>
      update(d => ({dayNotes: {...d.dayNotes, [date]: text}})),
    setMonthNote: (key, text) =>
      update(d => ({monthNotes: {...d.monthNotes, [key]: text}})),
    changeCapacityRule: patch =>
      update(d => ({
        settings: {
          ...d.settings,
          capacityRules: withRuleChange(
            d.settings.capacityRules,
            todayISO(),
            patch,
          ),
        },
      })),
    setDefaultCalendarView: view =>
      update(d => ({settings: {...d.settings, defaultCalendarView: view}})),
    setWeekStart: day =>
      update(d => ({settings: {...d.settings, weekStart: day}})),
    setDefaultEventMinutes: minutes =>
      update(d => ({settings: {...d.settings, defaultEventMinutes: minutes}})),
    setUsosSource: source =>
      update(d => ({
        settings: {...d.settings, usos: {...d.settings.usos, source}},
      })),
    markUsosHandled: keys =>
      update(d => {
        const handled = new Set(d.settings.usos.handled);
        for (const k of keys) handled.add(k);
        return {
          settings: {
            ...d.settings,
            usos: {...d.settings.usos, handled: [...handled]},
          },
        };
      }),
    clearUsosHandled: () =>
      update(d => ({
        settings: {...d.settings, usos: {...d.settings.usos, handled: []}},
      })),
    setDayCapacity: (date, patch) => {
      if (date < todayISO()) return;
      update(d => ({
        settings: {
          ...d.settings,
          dayCapacity: withDay(
            d.settings.dayCapacity,
            date,
            patch ?? {delta: undefined, override: undefined},
          ),
        },
      }));
    },
    addWorkSpan: (date, start, end) => {
      const id = uid();
      update(d => ({
        workLog: [
          ...d.workLog,
          createMessage(pb.WorkSpanSchema, {id, date, start, end}),
        ],
      }));
      return id;
    },
    addWorkHours: (date, hours) => {
      const id = uid();
      update(d => ({
        workLog: [
          ...d.workLog,
          createMessage(pb.WorkSpanSchema, {
            id,
            date,
            start: '',
            end: '',
            hours,
          }),
        ],
      }));
      return id;
    },
    updateWorkSpan: (id, patch) =>
      update(d => ({workLog: patchById(d.workLog, id, patch)})),
    deleteWorkSpan: id =>
      update(d => ({workLog: d.workLog.filter(s => s.id !== id)})),
    addTimer: () => {
      const id = uid();
      update(d => ({
        timers: [
          ...d.timers,
          createMessage(pb.TimerSchema, {id, startedAt: now()}),
        ],
      }));
      return id;
    },
    updateTimer: (id, patch) =>
      update(d => ({timers: patchById(d.timers, id, patch)})),
    deleteTimer: id =>
      update(d => ({timers: d.timers.filter(t => t.id !== id)})),
    setWorkSettings: patch =>
      update(d => ({settings: {...d.settings, ...patch}})),
    setGoogleTasks: on =>
      update(d => ({settings: {...d.settings, googleTasks: on}})),
    setWeekWorkTarget: (monday, hours) =>
      update(d => {
        const weekWorkTargets = {...d.settings.weekWorkTargets};
        if (hours === null) delete weekWorkTargets[monday];
        else weekWorkTargets[monday] = hours;
        return {settings: {...d.settings, weekWorkTargets}};
      }),
    setPlanCapacity: hours =>
      update(d => ({settings: {...d.settings, planCapacity: hours}})),
    setWeekCapacity: (monday, patch) =>
      update(d => {
        const {[monday]: old, ...rest} = d.settings.weekCapacity;
        const own = createMessage(pb.WeekCapacitySchema, {...old, ...patch});
        const weekCapacity =
          own.hours === undefined && !own.note.trim()
            ? rest
            : {...rest, [monday]: own};
        return {settings: {...d.settings, weekCapacity}};
      }),
  };
});

/** Subscribes to the whole data object. Prefer narrow selectors in hot components. */
export function useData() {
  return useStore(s => s.data);
}
