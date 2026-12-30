/**
 * @fileoverview The week's wrap-up: a line on the Week page while something is
 * left over, and the dialog it opens (a sheet on a phone).
 */

import {X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {fmtDuration} from '../format';
import {useLookups, useMediaQuery, useToday} from '../hooks';
import {shortDate} from '../model/dates';
import {isPick, lastDay, sessionDay, weekOf} from '../model/picks';
import type {ISODate} from '../model/types';
import {
  reviewWeek,
  weekAhead,
  weekRoom,
  weekToWrapUp,
  type Leftover,
  type ProjectReview,
  type WeekReview,
} from '../model/wrap_up';
import {useStore} from '../store';
import {dismissLastStep} from '../toast';
import {wrapUpWeek, type LeftoverChoice, type LeftoverTo} from '../wrap_up';
import {HoursInput} from './hours_input';
import {Modal} from './modal';
import {Sheet} from './phone/parts';

/** What's left over of the week on the page, or of the one before it. */
export function WrapUpLine({shown}: {shown: ISODate}) {
  const today = useToday();
  const week = weekToWrapUp(shown, today);
  return week ? <Line week={week} shown={shown} today={today} /> : null;
}

function Line({
  week,
  shown,
  today,
}: {
  week: ISODate;
  shown: ISODate;
  today: ISODate;
}) {
  const items = useStore(s => s.data.items);
  const allocations = useStore(s => s.data.allocations);
  const projects = useStore(s => s.data.projects);
  const review = useMemo(
    () => reviewWeek({items, allocations, projects}, week),
    [items, allocations, projects, week],
  );
  const [open, setOpen] = useState(false);
  if (!review.left) return null;
  const name =
    week === shown
      ? ''
      : week === weekOf(today)
        ? 'This week: '
        : 'Last week: ';
  return (
    <div className="flex shrink-0 items-center gap-1 px-2.5 pt-1 text-[12px] text-dim max-sm:mx-3 max-sm:mt-3 max-sm:h-11 max-sm:rounded-xl max-sm:border max-sm:border-line max-sm:bg-panel max-sm:py-0 max-sm:pr-0 max-sm:pl-4 max-sm:text-[14px]">
      <span>
        {name}
        {review.left} {review.left === 1 ? 'session' : 'sessions'}{' '}
        {lastDay(week) < today ? 'left over' : 'not done yet'}
      </span>
      <button
        className="rounded px-1 text-accent hover:underline max-sm:ml-auto max-sm:h-11 max-sm:px-4"
        onClick={() => setOpen(true)}
      >
        Wrap up
      </button>
      {open && (
        <WrapUp
          week={week}
          review={review}
          today={today}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** What's chosen for a leftover, and the hours it took if changed. */
interface Choice {
  to: LeftoverTo;
  hours?: number;
}

const NEXT: Choice = {to: 'next'};

function WrapUp({
  week,
  review,
  today,
  onClose,
}: {
  week: ISODate;
  review: WeekReview;
  today: ISODate;
  onClose(): void;
}) {
  const phone = useMediaQuery('(max-width: 639px)');
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const next = weekAhead(today);
  const nextName = next === weekOf(today) ? 'This week' : 'Next week';
  const choiceOf = ({alloc}: Leftover) => {
    const {to, hours = alloc.plannedHours} = choices[alloc.id] ?? NEXT;
    return {alloc, to, hours};
  };
  const chosen = review.projects.flatMap(p => p.left).map(choiceOf);
  const hoursTo = (to: LeftoverTo) =>
    chosen.filter(c => c.to === to).reduce((sum, c) => sum + c.hours, 0);
  const done = review.done + hoursTo('done');
  const scale =
    Math.max(...review.projects.map(p => Math.max(p.planned, p.done))) || 1;
  // The last change's Undo would lie over the sheet.
  useEffect(dismissLastStep, []);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>('input:checked')
      ?.focus({preventScroll: true});
  }, []);

  const title = `${fmtDuration(done)} done${done > review.planned ? ',' : ' of'} ${fmtDuration(review.planned)} planned`;
  const subtitle = `Week of ${shortDate(week)}`;
  const body = (
    <>
      <ul ref={list} className="space-y-3">
        {review.projects.map(p => (
          <ProjectRows
            key={p.project.id}
            project={p}
            scale={scale}
            nextName={nextName}
            choiceOf={choiceOf}
            onChoose={(id, c) => setChoices(all => ({...all, [id]: c}))}
          />
        ))}
      </ul>
      {/* On a phone, over the sheet's own padding at the bottom. */}
      <div className="sticky bottom-0 -mx-4 mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-panel px-4 py-3 max-sm:bottom-[calc(-1rem-env(safe-area-inset-bottom))] max-sm:-mb-[calc(1rem+env(safe-area-inset-bottom))] max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <NextWeek
          name={nextName}
          week={next}
          moving={hoursTo('next')}
          today={today}
        />
        <button
          className="btn-primary max-sm:h-11 max-sm:w-full max-sm:justify-center"
          onClick={() => {
            wrapUpWeek(week, next, chosen);
            onClose();
          }}
        >
          Wrap up
        </button>
      </div>
    </>
  );
  if (phone)
    return (
      <Sheet title={title} subtitle={subtitle} onClose={onClose}>
        {body}
      </Sheet>
    );
  return createPortal(
    <Modal onClose={onClose} width="max-w-2xl" label={`Wrap up: ${subtitle}`}>
      <div className="px-4 pt-4">
        <div className="mb-4 flex items-start">
          <div className="flex-1">
            <h2 className="text-[17px] font-semibold text-strong">{title}</h2>
            <p className="text-dim">{subtitle}</p>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {body}
      </div>
    </Modal>,
    document.body,
  );
}

/** A project's hours, done of planned, and under them what's left over. */
function ProjectRows({
  project: {project, planned, done: doneBefore, left},
  scale,
  nextName,
  choiceOf,
  onChoose,
}: {
  project: ProjectReview;
  /** The hours a full bar stands for. */
  scale: number;
  nextName: string;
  choiceOf(leftover: Leftover): LeftoverChoice;
  onChoose(id: string, choice: Choice): void;
}) {
  const done = left
    .map(choiceOf)
    .reduce((sum, c) => sum + (c.to === 'done' ? c.hours : 0), doneBefore);
  const width = (h: number) => ({
    width: `${Math.min(100, (h / scale) * 100)}%`,
  });
  return (
    <li>
      <div className="flex items-center gap-3 text-[13px] text-dim">
        <h3 className="min-w-0 flex-1 truncate font-medium text-fg">
          {project.name}
        </h3>
        <span className="tabular-nums">
          {fmtDuration(done)} of {fmtDuration(planned)}
        </span>
        <span aria-hidden className="relative h-2 w-28 max-sm:w-20">
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-line"
            style={width(planned)}
          />
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-accent"
            style={width(done)}
          />
        </span>
      </div>
      {left.length > 0 && (
        <ul className="mt-1 space-y-1 max-sm:space-y-2.5">
          {left.map(l => (
            <LeftoverRow
              key={l.alloc.id}
              leftover={l}
              nextName={nextName}
              choice={choiceOf(l)}
              onChoose={c => onChoose(l.alloc.id, c)}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function LeftoverRow({
  leftover: {alloc, item},
  nextName,
  choice,
  onChoose,
}: {
  leftover: Leftover;
  nextName: string;
  choice: LeftoverChoice;
  onChoose(choice: Choice): void;
}) {
  const lookups = useLookups();
  return (
    <li
      className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1.5 border-l-2 pl-2"
      style={{borderLeftColor: lookups.color(item)}}
    >
      <span className="min-w-0 flex-1 truncate text-strong">{item.title}</span>
      <span className="text-[12px] text-dim max-sm:text-[13px]">
        {isPick(alloc) ? 'no day' : sessionDay(alloc)}
      </span>
      <span className="flex h-7 w-16 items-center justify-end tabular-nums max-sm:h-9">
        {choice.to === 'done' ? (
          <HoursInput
            value={choice.hours}
            title={`Hours spent on “${item.title}”`}
            onChange={h => h !== undefined && onChoose({to: 'done', hours: h})}
            className="field w-16 max-sm:h-9"
          />
        ) : (
          fmtDuration(alloc.plannedHours)
        )}
      </span>
      <fieldset className="flex rounded-md border border-line p-0.5 text-[12px] max-sm:w-full max-sm:text-[14px]">
        <legend className="sr-only">{item.title}</legend>
        {(
          [
            ['next', nextName, 'Picked for the week, with no day yet'],
            ['backlog', 'Backlog', 'Off the plan, back with the tasks to plan'],
            ['done', 'Done', 'Done after all'],
          ] as const
        ).map(([to, label, title]) => (
          <label
            key={to}
            title={title}
            className="relative flex h-6 flex-1 cursor-pointer items-center justify-center rounded px-2.5 whitespace-nowrap text-dim hover:text-fg has-checked:bg-fg/12 has-checked:font-medium has-checked:text-strong has-focus-visible:outline-2 has-focus-visible:outline-accent max-sm:h-10"
          >
            <input
              type="radio"
              name={`wrap-up-${alloc.id}`}
              className="sr-only"
              checked={choice.to === to}
              onChange={() => onChoose({to})}
            />
            {label}
          </label>
        ))}
      </fieldset>
    </li>
  );
}

/** The week ahead with what's moving there, against its capacity. */
function NextWeek({
  name,
  week,
  moving,
  today,
}: {
  name: string;
  week: ISODate;
  /** Hours about to be added to it. */
  moving: number;
  today: ISODate;
}) {
  const allocations = useStore(s => s.data.allocations);
  const settings = useStore(s => s.data.settings);
  const {hours, capacity} = weekRoom({allocations, settings}, today, week);
  const total = hours + moving;
  const over = capacity === undefined ? 0 : Math.max(0, total - capacity);
  const full = Math.max(total, capacity ?? 0) || 1;
  const width = (h: number) => ({width: `${(h / full) * 100}%`});
  const already = Math.min(hours, total - over);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 text-[13px] text-dim tabular-nums max-sm:w-full max-sm:flex-none">
      <span className="whitespace-nowrap">
        {name}:{' '}
        <span className="font-semibold text-strong">{fmtDuration(total)}</span>
        {capacity !== undefined && ` of ${fmtDuration(capacity)}`}
        {over > 0 && (
          <span className="text-warn">, {fmtDuration(over)} over</span>
        )}
      </span>
      {capacity !== undefined && (
        <span
          aria-hidden
          className="flex h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-raised"
        >
          <span className="bg-accent" style={width(already)} />
          <span
            className="bg-accent/40"
            style={width(total - over - already)}
          />
          <span className="bg-warn" style={width(over)} />
        </span>
      )}
    </div>
  );
}
