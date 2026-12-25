/**
 * @fileoverview Logging climbs: pick the tries if it wasn't a flash, then tap
 * the grade. One tap logs one climb topped, and the tries go back to Flash.
 * Used while a session runs, and to add climbs to a finished one.
 */

import {Minus, Plus} from 'lucide-react';
import {useState} from 'react';
import type {Climb, Settings} from './model/data';
import {buttons, labelOf, scale, systemOf} from './model/grades';
import {triesText} from './model/sessions';
import {IN_BLOCK, Segmented} from './ui';

/** The tries offered before the grade; the last one opens a counter. */
const TRIES = ['1', '2', '3', '4', '5', '6'] as const;

/** "V4 flash logged", "V4 in 3 tries logged". */
export function loggedText(grade: string, tries: number): string {
  return `${grade} ${tries <= 1 ? 'flash' : `in ${triesText(tries)}`} logged`;
}

export function LogPanel({
  settings,
  climbs,
  onLog,
}: {
  settings: Settings;
  /** The session's climbs, counted on the buttons. */
  climbs: readonly Climb[];
  onLog(grade: string, tries: number): void;
}) {
  const [tries, setTries] = useState(1);
  // The grades left off the buttons, shown after More.
  const [more, setMore] = useState(false);
  const grades = buttons(settings);
  const hidden = scale(systemOf(settings)).filter(g => !grades.includes(g));
  const counts = new Map<string, number>();
  for (const c of climbs) {
    const label = labelOf(c.grade);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const log = (grade: string) => {
    onLog(grade, tries);
    setTries(1);
    setMore(false);
  };
  return (
    <section aria-label="Log a climb">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-[13px] font-medium text-dim">Tries</span>
        <Segmented
          label="Tries"
          options={TRIES.map(t => ({
            value: t,
            label: t === '1' ? 'Flash' : t === '6' ? '6+' : t,
          }))}
          value={String(Math.min(tries, 6)) as (typeof TRIES)[number]}
          onChange={t => setTries(Number(t))}
        />
      </div>
      {tries >= 6 && (
        <div className="mb-3 flex items-center justify-end gap-3 text-[14px] text-dim">
          More tries
          <button
            type="button"
            aria-label="One try fewer"
            onClick={() => setTries(Math.max(6, tries - 1))}
            className={`flex h-9 w-9 items-center justify-center rounded-full ${IN_BLOCK}`}
          >
            <Minus size={16} />
          </button>
          <span className="w-6 text-center text-[17px] font-semibold text-strong tabular-nums">
            {tries}
          </span>
          <button
            type="button"
            aria-label="One try more"
            onClick={() => setTries(tries + 1)}
            className={`flex h-9 w-9 items-center justify-center rounded-full ${IN_BLOCK}`}
          >
            <Plus size={16} />
          </button>
        </div>
      )}
      <h2 className="mb-2 text-[13px] font-medium text-dim">
        Topped one? Tap its grade
      </h2>
      <div className="grid grid-cols-4 gap-2">
        {grades.map(g => (
          <GradeButton key={g} grade={g} count={counts.get(g)} onLog={log} />
        ))}
        {hidden.length > 0 && (
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore(!more)}
            className="flex h-14 items-center justify-center rounded-2xl text-[15px] font-medium text-accent"
          >
            {more ? 'Less' : 'More'}
          </button>
        )}
      </div>
      {more && (
        <>
          <h2 className="mt-3 mb-2 text-[13px] font-medium text-dim">
            Other grades
          </h2>
          <div className="grid max-h-48 grid-cols-6 gap-1.5 overflow-y-auto">
            {hidden.map(g => (
              <GradeButton
                key={g}
                grade={g}
                count={counts.get(g)}
                onLog={log}
                small
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** A grade to tap when a climb is topped, with how many so far. */
function GradeButton({
  grade,
  count = 0,
  onLog,
  small = false,
}: {
  grade: string;
  count?: number;
  onLog(grade: string): void;
  /** Among More's other grades. */
  small?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onLog(grade)}
      className={`relative flex items-center justify-center bg-raised font-semibold text-strong active:bg-accent/25 ${small ? 'h-11 rounded-xl text-[15px]' : 'h-14 rounded-2xl text-[18px]'}`}
    >
      {grade}
      {count > 0 && (
        <span className="absolute top-1 right-1 rounded-full bg-accent px-1.5 text-[12px] font-semibold text-on-accent tabular-nums">
          {count}
        </span>
      )}
    </button>
  );
}
