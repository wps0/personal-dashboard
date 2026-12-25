import {Zap} from 'lucide-react';
import {useEffect, useState} from 'react';
import {ClimbSheet} from './climb_sheet';
import {settingsOf, type Climb, type Place, type Session} from './model/data';
import {hhmm, isoDate, shortDate} from './model/dates';
import {LogPanel, loggedText} from './log_panel';
import {buttons, gradeOf, labelOf, systemOf} from './model/grades';
import {placeById} from './model/places';
import {
  climbsOf,
  finishSession,
  forgottenSince,
  formatLength,
  hardest,
  lengthOf,
  logClimb,
  runningSession,
  timeOf,
  triesText,
} from './model/sessions';
import {href, navigate} from './router';
import {change, useClimb} from './store';
import {Header, Swatch, TopBar, UndoBar, WIDTH} from './ui';

/** The time now, updated every `ms`. */
function useNow(ms: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

/** The running session: its climbs so far, and the panel that logs one. */
export function SessionView() {
  const data = useClimb(s => s.data);
  const session = runningSession(data);
  const now = useNow(15_000);
  const [editing, setEditing] = useState<string>();
  if (!session)
    return (
      <div className="flex h-full flex-col bg-bg text-[15px]">
        <TopBar active={null} />
        <Header
          title="No session running"
          back={{name: 'today'}}
          right={<span />}
        />
        <p className="px-4 pt-6 text-dim">
          Start one on{' '}
          <a href={href({name: 'today'})} className="text-accent">
            Today
          </a>
          .
        </p>
      </div>
    );
  const place = placeById(data, session.placeId);
  const settings = settingsOf(data);
  const system = systemOf(settings);
  const grades = buttons(settings);
  const climbs = climbsOf(data, session.id);
  const flashed = climbs.filter(c => c.tries <= 1).length;
  const top = hardest(climbs, system);
  const editingClimb = climbs.find(c => c.id === editing);

  const log = (grade: string, tries: number) => {
    const at = new Date();
    change(
      d => logClimb(d, session.id, gradeOf(system, grade), tries, at)[0],
      loggedText(grade, tries),
    );
  };
  const finish = () => {
    const n = climbs.length;
    change(
      d => finishSession(d, session.id, new Date()),
      n
        ? `Session saved: ${n} climb${n === 1 ? '' : 's'}`
        : 'Nothing logged, so the session isn’t kept',
    );
    navigate(n ? {name: 'summary', id: session.id} : {name: 'today'});
  };

  return (
    <div className={`relative flex h-full flex-col bg-bg text-[15px] ${WIDTH}`}>
      <TopBar active={null} />
      <Header
        back={{name: 'today'}}
        title={
          <span className="flex items-baseline gap-2">
            <span className="truncate">{place?.name ?? 'Session'}</span>
            <span className="shrink-0 text-[14px] font-normal tabular-nums text-dim">
              {formatLength(lengthOf(session, now))}
            </span>
          </span>
        }
        right={
          <button
            type="button"
            onClick={finish}
            className="flex h-10 items-center rounded-full bg-raised px-4 text-[15px] font-semibold text-strong"
          >
            Finish
          </button>
        }
      />
      <div className="shrink-0 px-4 pb-2 empty:hidden">
        <ForgottenSession session={session} now={now} />
      </div>
      <div className="flex shrink-0 items-center gap-3 px-4 pb-2 text-[13px] text-dim">
        <span>
          <b className="text-[17px] font-semibold text-strong">
            {climbs.length}
          </b>{' '}
          climb{climbs.length === 1 ? '' : 's'}
        </span>
        <span>
          <b className="text-[17px] font-semibold text-strong">{flashed}</b>{' '}
          flashed
        </span>
        {top && <span className="ml-auto">hardest {top}</span>}
      </div>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row-reverse">
        <div className="flex min-h-0 flex-1 flex-col">
          <ul className="min-h-0 flex-1 divide-y divide-line/70 overflow-y-auto">
            {climbs.map(c => (
              <ClimbRow
                key={c.id}
                climb={c}
                place={place}
                onOpen={() => setEditing(c.id)}
              />
            ))}
            {!climbs.length && (
              <li className="px-4 py-6 text-center text-[14px] text-dim">
                Topped one? If it wasn&apos;t a flash, pick the tries first.
                Then tap its grade.
              </li>
            )}
          </ul>
          {/* Over the list, so the grade buttons stay put when it comes and goes. */}
          <UndoBar />
        </div>
        <div className="shrink-0 px-4 pt-3 pb-3 lg:w-1/2 lg:overflow-y-auto">
          <LogPanel settings={settings} climbs={climbs} onLog={log} />
        </div>
      </div>
      {editingClimb && (
        <ClimbSheet
          climb={editingClimb}
          session={session}
          place={place}
          grades={grades}
          system={system}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}

/**
 * A running session nothing was logged in for hours: Finish ends it when
 * its last climb was, rather than now; with no climbs, it's dropped.
 */
export function ForgottenSession({
  session,
  now,
}: {
  session: Session;
  now: Date;
}) {
  const since = forgottenSince(session, now);
  if (!since) return null;
  const n = session.climbs.length;
  const when =
    isoDate(since) === isoDate(now)
      ? `at ${hhmm(since)}`
      : `on ${shortDate(isoDate(since))} at ${hhmm(since)}`;
  const finish = () => {
    change(
      d => finishSession(d, session.id, since),
      n
        ? `Session finished at ${hhmm(since)}`
        : 'Nothing logged, so the session isn’t kept',
    );
    navigate(n ? {name: 'summary', id: session.id} : {name: 'today'});
  };
  return (
    <div className="rounded-2xl bg-accent/15 p-3 text-[14px] text-fg">
      <p>
        Still climbing?{' '}
        {n
          ? `The last climb was logged ${when}.`
          : `Nothing logged since it started ${when}.`}
      </p>
      <button
        type="button"
        onClick={finish}
        className="mt-2 flex h-11 w-full items-center justify-center rounded-xl bg-raised font-semibold text-strong"
      >
        {n ? `Finish at ${hhmm(since)}` : 'Drop this session'}
      </button>
    </div>
  );
}

function ClimbRow({
  climb,
  place,
  onOpen,
}: {
  climb: Climb;
  place: Place | undefined;
  onOpen(): void;
}) {
  const colour = place?.colours.find(c => c.id === climb.colourId);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-12 w-full items-center gap-3 px-4 text-left"
      >
        <span className="w-12 text-[17px] font-semibold text-strong">
          {labelOf(climb.grade)}
        </span>
        <span className="text-[14px] text-fg">
          {climb.tries <= 1 ? (
            <span className="flex items-center gap-1 text-accent">
              <Zap size={13} aria-hidden /> flash
            </span>
          ) : (
            triesText(climb.tries)
          )}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[14px] text-dim">
          {colour && <Swatch hex={colour.hex} size="h-3.5 w-3.5" />}
          <span className="truncate">{climb.name}</span>
        </span>
        <span className="w-12 text-right text-[13px] tabular-nums text-dim">
          {timeOf(climb.at)}
        </span>
      </button>
    </li>
  );
}
