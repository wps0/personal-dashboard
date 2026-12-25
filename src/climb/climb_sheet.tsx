/** @fileoverview Editing a logged climb, during the session or after it. */

import {timestampDate, timestampFromDate} from '@bufbuild/protobuf/wkt';
import {Minus, Plus, Trash2} from 'lucide-react';
import {useEffect, useState} from 'react';
import {type Climb, type GradeSystem, type Place} from './model/data';
import {gradeOf, labelOf, scale} from './model/grades';
import {deleteClimb, timeOf, updateClimb} from './model/sessions';
import {atTime, isoDate} from './model/dates';
import {change} from './store';
import {Swatch} from './ui';

/** A logged climb, opened from the list: everything but the grade is optional. */
export function ClimbSheet({
  climb,
  place,
  grades,
  system,
  onClose,
}: {
  climb: Climb;
  place: Place | undefined;
  /** The logging buttons' grades; More offers the rest of the scale. */
  grades: readonly string[];
  system: GradeSystem;
  onClose(): void;
}) {
  const logged = labelOf(climb.grade);
  const [grade, setGrade] = useState(logged);
  const [tries, setTries] = useState(Math.max(1, climb.tries));
  const [colourId, setColourId] = useState(climb.colourId);
  const [name, setName] = useState(climb.name ?? '');
  const [comment, setComment] = useState(climb.comment ?? '');
  const logTime = timeOf(climb.at);
  const [time, setTime] = useState(logTime);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const listed = more ? scale(system) : grades;
  // The climb's own grade stays offered, should it be outside the buttons.
  const offered = listed.includes(logged) ? listed : [logged, ...listed];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const save = () => {
    let at = climb.at;
    // An untouched time keeps its seconds, and so its place in the list.
    if (time !== logTime) {
      const day = isoDate(at ? timestampDate(at) : new Date());
      const typed = atTime(day, time);
      if (!typed) {
        setError('Times look like 18:30.');
        return;
      }
      at = timestampFromDate(typed);
    }
    change(
      d =>
        updateClimb(d, climb.id, {
          at,
          grade: grade === logged ? climb.grade : gradeOf(system, grade),
          tries,
          colourId,
          name: name.trim() || undefined,
          comment: comment.trim() || undefined,
        }),
      `The ${timeOf(climb.at)} climb changed`,
    );
    onClose();
  };
  const colours = place?.colours ?? [];
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label={`Climb at ${timeOf(climb.at)}`}
        className="max-h-full overflow-y-auto rounded-t-[28px] bg-panel px-4 pt-3 pb-5 shadow-2xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <div className="mb-3 flex items-center">
          <h2 className="flex-1 text-[17px] font-semibold text-strong">
            Climb at {timeOf(climb.at)}
          </h2>
          <button
            type="button"
            onClick={() => {
              change(d => deleteClimb(d, climb.id), `Deleted a ${logged}`);
              onClose();
            }}
            className="flex h-10 items-center gap-1.5 rounded-full px-3 text-[14px] text-danger"
          >
            <Trash2 size={16} aria-hidden /> Delete
          </button>
        </div>
        <div className="mb-1 text-[12px] text-dim">Grade</div>
        <div className="grid grid-cols-6 gap-1.5">
          {offered.map(g => (
            <button
              key={g}
              type="button"
              aria-pressed={g === grade}
              onClick={() => setGrade(g)}
              className={`h-10 rounded-xl text-[15px] font-semibold ${g === grade ? 'bg-accent text-on-accent' : 'bg-raised text-fg'}`}
            >
              {g}
            </button>
          ))}
          {!more && grades.length < scale(system).length && (
            <button
              type="button"
              onClick={() => setMore(true)}
              className="h-10 rounded-xl text-[14px] font-medium text-accent"
            >
              More
            </button>
          )}
        </div>
        <div className="mt-4 flex items-center gap-3">
          <label className="flex items-center gap-2 text-[12px] text-dim">
            Time
            <input
              value={time}
              inputMode="numeric"
              onChange={e => setTime(e.target.value)}
              className="h-11 w-20 rounded-2xl bg-raised text-center text-[15px] text-strong tabular-nums"
            />
          </label>
          <span className="flex-1 text-right text-[12px] text-dim">
            Tries{tries <= 1 && <span className="text-accent"> · flash</span>}
          </span>
          <button
            type="button"
            aria-label="One try fewer"
            onClick={() => setTries(Math.max(1, tries - 1))}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-raised text-fg"
          >
            <Minus size={18} />
          </button>
          <span className="w-8 text-center text-[20px] font-semibold tabular-nums text-strong">
            {tries}
          </span>
          <button
            type="button"
            aria-label="One try more"
            onClick={() => setTries(tries + 1)}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-raised text-fg"
          >
            <Plus size={18} />
          </button>
        </div>
        {colours.length > 0 && (
          <>
            <div className="mt-4 mb-1 text-[12px] text-dim">
              Colour (optional)
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={!colourId}
                onClick={() => setColourId(undefined)}
                className={`h-10 rounded-full px-3 text-[14px] ${colourId ? 'bg-raised text-fg' : 'bg-accent font-semibold text-on-accent'}`}
              >
                None
              </button>
              {colours.map(c => (
                <button
                  key={c.id}
                  type="button"
                  aria-label={c.name}
                  aria-pressed={c.id === colourId}
                  onClick={() => setColourId(c.id)}
                  className={`flex h-10 w-10 items-center justify-center rounded-full ${c.id === colourId ? 'ring-2 ring-accent' : ''}`}
                >
                  <Swatch hex={c.hex} />
                </button>
              ))}
            </div>
          </>
        )}
        <div className="mt-4 mb-1 text-[12px] text-dim">Name (optional)</div>
        <input
          value={name}
          aria-label="Name"
          onChange={e => setName(e.target.value)}
          placeholder="the overhang by the window"
          className="h-12 w-full rounded-2xl bg-raised px-4 text-[15px] text-strong placeholder:text-dim"
        />
        <div className="mt-4 mb-1 text-[12px] text-dim">Comment (optional)</div>
        <textarea
          value={comment}
          aria-label="Comment"
          rows={2}
          onChange={e => setComment(e.target.value)}
          placeholder="the beta, how it felt"
          className="w-full resize-none rounded-2xl bg-raised px-4 py-3 text-[15px] text-strong placeholder:text-dim"
        />
        {error && <p className="mt-2 text-[14px] text-danger">{error}</p>}
        <button
          type="button"
          onClick={save}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-[16px] font-semibold text-on-accent"
        >
          Save
        </button>
      </div>
    </div>
  );
}
