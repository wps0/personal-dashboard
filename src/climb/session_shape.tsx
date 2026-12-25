/**
 * @fileoverview A session drawn as it was climbed: a mark per climb, along
 * the time and up the grades. Filled is a flash; a ring holds its tries.
 */

import {timestampMs} from '@bufbuild/protobuf/wkt';
import type {Climb, GradeSystem, Session} from './model/data';
import {labelOf, scale} from './model/grades';
import {rank, timeOf, triesText} from './model/sessions';

/** The easiest and the hardest grade drawn, as places on the scale. */
export type GradeRange = readonly [number, number];

/** What the climbs of `sessions` span, so that several share one height. */
export function gradeRange(
  sessions: readonly Session[],
  system: GradeSystem,
): GradeRange {
  const ranks = sessions
    .flatMap(s => s.climbs.map(c => rank(c, system)))
    .filter(r => r >= 0);
  return ranks.length ? [Math.min(...ranks), Math.max(...ranks)] : [0, 1];
}

function byTime(session: Session): Climb[] {
  const ms = (c: Climb) => (c.at ? timestampMs(c.at) : 0);
  return [...session.climbs].sort((a, b) => ms(a) - ms(b));
}

/** From 0 at the bottom to 1 at the top. */
function height(r: number, [lo, hi]: GradeRange): number {
  return hi > lo ? (r - lo) / (hi - lo) : 0.5;
}

const MINI = {w: 150, h: 40, r: 3.5};

/** The shape alone, for a row in a list: the climbs evenly spaced. */
export function ShapeMini({
  session,
  range,
  system,
}: {
  session: Session;
  range: GradeRange;
  system: GradeSystem;
}) {
  const climbs = byTime(session).filter(c => rank(c, system) >= 0);
  const {w, h, r} = MINI;
  const x = (i: number) =>
    r + 1 + (i / Math.max(1, climbs.length - 1)) * (w - 2 * r - 2);
  const y = (c: Climb) =>
    h - r - 1 - height(rank(c, system), range) * (h - 2 * r - 2);
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-10 w-[150px] shrink-0"
      role="img"
      aria-label={climbs.map(c => labelOf(c.grade)).join(', ')}
    >
      {climbs.map((c, i) => (
        <circle
          key={c.id}
          cx={x(i)}
          cy={y(c)}
          r={r}
          fill={c.tries <= 1 ? 'var(--color-accent)' : 'none'}
          stroke={c.tries <= 1 ? 'var(--color-accent)' : 'var(--color-dim)'}
          strokeWidth="1.5"
        />
      ))}
    </svg>
  );
}

/** The session at full size; a mark opens its climb. */
export function SessionShape({
  session,
  system,
  onOpen,
}: {
  session: Session;
  system: GradeSystem;
  onOpen(id: string): void;
}) {
  const range = gradeRange([session], system);
  const climbs = byTime(session).filter(c => rank(c, system) >= 0);
  const at = (c: Climb) => (c.at ? timestampMs(c.at) : 0);
  const times = climbs.map(at);
  // The session's own ends, or the climbs' if some were logged outside them.
  const from = Math.min(
    session.start ? timestampMs(session.start) : Infinity,
    ...times,
  );
  const to = Math.max(session.end ? timestampMs(session.end) : 0, ...times);
  const taken = new Set<string>();
  const marks = climbs.map(c => {
    const r = rank(c, system);
    let x = to > from ? ((at(c) - from) / (to - from)) * 100 : 50;
    // Climbs of one grade at one time (added later) go side by side.
    while (taken.has(`${r} ${Math.round(x / 4)}`)) x -= 4;
    taken.add(`${r} ${Math.round(x / 4)}`);
    return {c, r, x};
  });
  const grades = [...new Set(marks.map(m => m.r))];
  const rows = Math.max(1, range[1] - range[0]);
  const bottom = (r: number) => `${height(r, range) * 100}%`;
  return (
    <figure className="pl-12">
      <div
        className="relative mx-3 my-3"
        style={{height: Math.min(200, 60 + rows * 16)}}
      >
        {grades.map(r => (
          <span
            key={r}
            className="absolute -inset-x-3 border-t border-line"
            style={{bottom: bottom(r)}}
          >
            <span className="absolute right-full mr-3 -translate-y-1/2 text-[13px] text-dim">
              {scale(system)[r]}
            </span>
          </span>
        ))}
        {marks.map(({c, r, x}) => {
          const flash = c.tries <= 1;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onOpen(c.id)}
              title={[
                `${timeOf(c.at)}, ${labelOf(c.grade)}, ${triesText(c.tries)}`,
                c.name,
                c.comment,
              ]
                .filter(Boolean)
                .join('\n')}
              aria-label={`${labelOf(c.grade)} at ${timeOf(c.at)}, ${triesText(c.tries)}`}
              className={`absolute flex h-6 w-6 -translate-x-1/2 translate-y-1/2 items-center justify-center rounded-full border-2 text-[12px] font-semibold tabular-nums hover:ring-4 hover:ring-accent/25 ${flash ? 'border-accent bg-accent' : 'border-dim bg-bg text-fg'}`}
              style={{left: `${x}%`, bottom: bottom(r)}}
            >
              {!flash && c.tries}
            </button>
          );
        })}
      </div>
      <figcaption className="mt-5 flex text-[13px] text-dim tabular-nums">
        <span className="flex-1">{timeOf(session.start)}</span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-accent" /> flash
          <span className="ml-3 h-3 w-3 rounded-full border-2 border-dim" />{' '}
          with its tries
        </span>
        <span className="flex-1 text-right">{timeOf(session.end)}</span>
      </figcaption>
    </figure>
  );
}
