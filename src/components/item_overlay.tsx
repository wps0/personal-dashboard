import {useMemo, useState, type ReactNode} from 'react';
import {BufferedInput, BufferedTextarea} from './buffered';
import {DateField} from './date_field';
import {StatusSelect} from './status_select';
import {TimeSelect} from './time_select';
import {Select} from './ui/select';
import {CalendarPlus, Trash2, X} from 'lucide-react';
import {DurationInput} from './duration_input';
import {HoursInput} from './hours_input';
import {Markdown} from './markdown';
import {GroupSelect} from './group_select';
import {Modal} from './modal';
import {SuggestSessions} from './suggest_sessions';
import {countdown, dayName, formatMedium, shortDate} from '../model/dates';
import {isPick, sessionDay} from '../model/picks';
import {endMinutes, fromMinutes, toMinutes} from '../model/time';
import {useToday} from '../hooks';
import {
  hoursBreakdown,
  isItemDone,
  statusLabel,
  urgency,
} from '../model/selectors';
import {
  ItemKind,
  type Allocation,
  type ISODate,
  type Item,
} from '../model/types';
import {fmtDuration, KIND_OPTIONS, URGENCY_CLASS} from '../format';
import {navigate} from '../router';
import {useStore} from '../store';
import {useUi} from '../ui';
import {
  changeItem,
  completeItem,
  deleteItem as deleteItemAction,
  planSession,
  removeSession,
  sessionToEvent,
  toggleSession,
  updateSession,
} from '../actions';

/** Task details: fields, planned sessions, notes. Opened by clicking any task. */
export function ItemOverlay() {
  const id = useUi(s => s.openItemId);
  const close = useUi(s => s.openItem);
  const item = useStore(s =>
    id ? s.data.items.find(i => i.id === id) : undefined,
  );
  if (!id || !item) return null;
  return (
    <Modal onClose={() => close(null)} width="max-w-2xl">
      <ItemDetails key={item.id} item={item} onClose={() => close(null)} />
    </Modal>
  );
}

function ItemDetails({item, onClose}: {item: Item; onClose(): void}) {
  const projects = useStore(s => s.data.projects);
  const areas = useStore(s => s.data.areas);
  const allAllocs = useStore(s => s.data.allocations);
  const allocs = useMemo(
    () =>
      allAllocs
        .filter(a => a.itemId === item.id)
        .sort((a, b) =>
          (a.date + (a.start ?? '')).localeCompare(b.date + (b.start ?? '')),
        ),
    [allAllocs, item.id],
  );
  const [editingNotes, setEditingNotes] = useState(!item.notes);
  // While the suggestion is open: the time it was opened, in minutes.
  const [suggestAt, setSuggestAt] = useState<number | null>(null);
  const today = useToday();
  // A text field has its own undo, so its text isn't recorded.
  const setText = (patch: Pick<Partial<Item>, 'title' | 'notes'>) =>
    useStore.getState().updateItem(item.id, patch);
  const set = (patch: Partial<Item>, message: string) =>
    changeItem(item, patch, message);
  const project = projects.find(p => p.id === item.projectId);
  const color = areas.find(a => a.id === project?.areaId)?.color;

  const hours = hoursBreakdown(item.estimateHours, allocs);

  return (
    <div className="flex flex-col">
      <header
        className="flex items-start gap-2 border-b border-line p-3"
        style={{borderTop: `3px solid ${color ?? 'transparent'}`}}
      >
        <div className="min-w-0 flex-1">
          <BufferedInput
            value={item.title}
            onCommit={title => title.trim() && setText({title: title.trim()})}
            className={`w-full rounded px-1 text-base font-semibold text-strong hover:bg-raised focus:bg-raised ${isItemDone(item) ? 'line-through decoration-dim' : ''}`}
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-2 px-1">
            <Select
              value={item.projectId}
              onChange={projectId =>
                set(
                  {projectId},
                  `moved to ${projects.find(p => p.id === projectId)?.name}`,
                )
              }
              options={projects.map(p => ({
                value: p.id,
                label: p.name,
                color: areas.find(a => a.id === p.areaId)?.color,
              }))}
              className="w-48"
              ariaLabel="Project"
            />
            {!!project?.groups.length && (
              <GroupSelect
                item={item}
                groups={project.groups}
                className="w-36"
                ariaLabel="Group"
              />
            )}
            <Select
              value={item.kind}
              onChange={kind => set({kind}, 'kind changed')}
              options={KIND_OPTIONS}
              className="w-32"
              ariaLabel="Kind"
            />
            <StatusSelect
              value={item.status}
              onChange={status =>
                set({status}, statusLabel(status).toLowerCase())
              }
              variant="field"
              className="w-36"
            />
          </div>
        </div>
        {/* Delete up here, like the event card's: the corner below is Close. */}
        <button
          className="icon-btn hover:!text-danger"
          onClick={() => {
            onClose();
            deleteItemAction(item);
          }}
          aria-label="Delete task"
          title="Delete task"
        >
          <Trash2 size={16} />
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </header>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-b border-line p-3 sm:grid-cols-[1.3fr_1.3fr_0.8fr_1fr]">
        <Field label="Due">
          <DateField
            optional
            value={item.dueDate}
            onChange={dueDate => set({dueDate}, 'due date changed')}
            format={d => compactDate(d, today)}
            placeholder="No due date"
            className="w-full"
          />
          {item.dueDate && !isItemDone(item) && (
            <span
              className={`tabular-nums text-[11px] ${URGENCY_CLASS[urgency(item.dueDate, today)]}`}
            >
              {countdown(item.dueDate, today)}
            </span>
          )}
        </Field>
        {(item.kind === ItemKind.CLASS || item.heldOn) && (
          <Field label="Held on">
            <DateField
              optional
              value={item.heldOn}
              onChange={heldOn => set({heldOn}, 'class date changed')}
              format={d => compactDate(d, today)}
              placeholder="Not set"
              className="w-full"
            />
          </Field>
        )}
        <Field label="Estimate">
          <span className="flex items-center gap-1">
            <HoursInput
              optional
              value={item.estimateHours}
              onChange={estimateHours =>
                set({estimateHours}, 'estimate changed')
              }
              className="field w-20"
            />
          </span>
        </Field>
        <Field label="Hours">
          {/* Parts of the estimate: they add up to it. */}
          <span className="tabular-nums">
            {fmtDuration(hours.spent)} spent · {fmtDuration(hours.planned)}{' '}
            planned
            {hours.over ? (
              <span className="text-warn">
                {' '}
                · {fmtDuration(hours.over)} over the estimate
              </span>
            ) : hours.unplanned ? (
              <span> · {fmtDuration(hours.unplanned)} not planned yet</span>
            ) : (
              hours.unplanned === 0 && (
                <span className="text-dim"> · all planned</span>
              )
            )}
          </span>
        </Field>
      </div>

      <section className="border-b border-line p-3">
        <div className="mb-1 flex items-center">
          <span className="label">Sessions</span>
        </div>
        {allocs.length === 0 ? (
          <p className="text-[12px] text-dim">
            Not planned yet. Drag it onto a day in the week view, or add a
            session here.
          </p>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="text-left text-[12px] text-dim [&>th]:px-1 [&>th]:font-normal">
                <th className="w-6" />
                <th>Date</th>
                {/* Start – end, or a length while it has no start time. */}
                <th>Time</th>
                <th className="text-right max-sm:hidden">Actual</th>
                <th className="w-6" />
              </tr>
            </thead>
            <tbody>
              {allocs.map(a => (
                <SessionRow key={a.id} alloc={a} today={today} />
              ))}
            </tbody>
          </table>
        )}
        <div className="mt-1 flex flex-wrap gap-1">
          <button
            className="btn-ghost text-[11px]"
            onClick={() => planSession(item.id, today, 1, 'Session added')}
          >
            + add session today
          </button>
          {!isItemDone(item) && suggestAt === null && (
            <button
              className="btn-ghost text-[11px]"
              onClick={() => {
                const now = new Date();
                setSuggestAt(now.getHours() * 60 + now.getMinutes());
              }}
            >
              suggest sessions…
            </button>
          )}
        </div>
        {suggestAt !== null && (
          <SuggestSessions
            item={item}
            now={suggestAt}
            onClose={() => setSuggestAt(null)}
          />
        )}
      </section>

      <section className="p-3">
        <div className="mb-1 flex items-center">
          <span className="label">Notes</span>
          {item.notes && (
            <button
              className="btn-ghost ml-auto text-[11px]"
              onClick={() => setEditingNotes(e => !e)}
            >
              {editingNotes ? 'preview' : 'edit'}
            </button>
          )}
        </div>
        {editingNotes ? (
          <BufferedTextarea
            className="field scroll-thin h-36 w-full resize-y tabular-nums text-[12px]"
            placeholder="Markdown: details, links, where you stopped…"
            value={item.notes ?? ''}
            onCommit={notes => setText({notes})}
          />
        ) : (
          <div
            className="cursor-text rounded p-1 hover:bg-raised"
            onClick={() => setEditingNotes(true)}
          >
            <Markdown source={item.notes ?? ''} />
          </div>
        )}
      </section>

      <footer className="flex items-center gap-2 border-t border-line px-3 py-2">
        {!isItemDone(item) && (
          <button className="btn" onClick={() => completeItem(item)}>
            ✓ Mark complete
          </button>
        )}
        {project && (
          <button
            className="btn-ghost"
            onClick={() => {
              onClose();
              navigate({name: 'projects', id: project.id});
            }}
          >
            open project ↗
          </button>
        )}
        <button className="btn ml-auto" onClick={onClose}>
          Close
        </button>
      </footer>
    </div>
  );
}

/** "Wed, 28 Oct", with the year only when it isn't this year's: fits a phone. */
function compactDate(d: ISODate, today: ISODate): string {
  return d.slice(0, 4) === today.slice(0, 4)
    ? `${dayName(d)}, ${shortDate(d)}`
    : formatMedium(d);
}

function SessionRow({alloc, today}: {alloc: Allocation; today: string}) {
  const missed = !alloc.done && alloc.date < today;
  // It has a week, but no day or time yet.
  const pick = isPick(alloc);
  const {start} = alloc;
  // A timed session's end: its start plus its planned length.
  const end =
    start &&
    fromMinutes(toMinutes(start) + Math.round(alloc.plannedHours * 60));
  const actual = (
    <DurationInput
      value={alloc.actualHours ?? alloc.plannedHours}
      onChange={h => updateSession(alloc.id, {actualHours: h}, 'Hours changed')}
      title={`Actual time (planned ${fmtDuration(alloc.plannedHours)})`}
      className="w-14 text-[12px] text-ok"
    />
  );
  return (
    <tr className="group">
      <td className="px-1">
        <input
          type="checkbox"
          checked={alloc.done}
          onChange={() => toggleSession(alloc.id)}
          className="accent-ok"
        />
      </td>
      <td className="px-1">
        <DateField
          value={alloc.date}
          onChange={date => date && updateSession(alloc.id, {date})}
          variant="ghost"
          format={d => (pick ? sessionDay(alloc) : compactDate(d, today))}
          className={missed ? 'text-danger' : ''}
        />
      </td>
      <td className="px-1">
        <span className="flex flex-wrap items-center">
          {!pick && (
            <TimeSelect
              value={start ?? '--:--'}
              // Moving the start keeps the length: the end moves along.
              onChange={t =>
                t !== '--:--' && updateSession(alloc.id, {start: t})
              }
              variant="ghost"
              className="w-fit"
              ariaLabel="Start time"
            />
          )}
          {start && end ? (
            <>
              <span className="px-0.5 text-dim">–</span>
              <TimeSelect
                value={end}
                after={start}
                onChange={t =>
                  updateSession(
                    alloc.id,
                    {plannedHours: (endMinutes(t) - toMinutes(start)) / 60},
                    'Session length changed',
                  )
                }
                variant="ghost"
                className="w-fit"
                ariaLabel="End time"
              />
              <button
                className="icon-btn h-5 w-5"
                aria-label="Clear start time"
                title="No set time: keep just its length"
                onClick={() =>
                  updateSession(
                    alloc.id,
                    {start: undefined},
                    'Start time cleared',
                  )
                }
              >
                <X size={12} />
              </button>
            </>
          ) : (
            <DurationInput
              value={alloc.plannedHours}
              onChange={h =>
                h > 0 &&
                updateSession(
                  alloc.id,
                  {plannedHours: h},
                  'Session length changed',
                )
              }
              title="Planned time"
              className="w-14 text-[12px]"
            />
          )}
          {/* On phones the actual time goes under the planned one. */}
          {alloc.done && (
            <span className="flex basis-full items-center gap-1 pl-2 text-[11px] text-dim sm:hidden">
              actual {actual}
            </span>
          )}
        </span>
      </td>
      <td className="px-1 text-right max-sm:hidden">
        {alloc.done ? actual : <span className="text-dim">–</span>}
      </td>
      <td className="px-1 text-right whitespace-nowrap">
        {/* Back to an event of its own: not once done, its hours spent. */}
        {!alloc.done && !pick && (
          <button
            className="icon-btn invisible h-6 w-6 group-focus-within:visible group-hover:visible pointer-coarse:visible"
            onClick={() => sessionToEvent(alloc)}
            title="Make it an event instead (the task stays)"
            aria-label="Make it an event"
          >
            <CalendarPlus size={13} />
          </button>
        )}
        <button
          className="icon-btn invisible h-6 w-6 group-focus-within:visible group-hover:visible hover:!text-danger pointer-coarse:visible"
          onClick={() => removeSession(alloc.id, 'Session removed')}
          title="Remove session"
        >
          <Trash2 size={13} />
        </button>
      </td>
    </tr>
  );
}

function Field({label, children}: {label: string; children: ReactNode}) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[12px] text-dim">{label}</span>
      {children}
    </label>
  );
}
