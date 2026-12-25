import {
  timestampDate,
  timestampFromDate,
  timestampMs,
} from '@bufbuild/protobuf/wkt';
import {Pencil, Plus, Trash2, Trophy, Undo2, Zap} from 'lucide-react';
import {useEffect, useState, type ReactNode} from 'react';
import {NowVsPast, num, Tile, trendOf} from './charts';
import {ClimbSheet} from './climb_sheet';
import {LogPanel, loggedText} from './log_panel';
import {settingsOf, type Climb, type Place, type Session} from './model/data';
import {addDays, atTime, shortDate} from './model/dates';
import {buttons, gradeOf, labelOf, systemOf, scale} from './model/grades';
import {placeById} from './model/places';
import {
  dayOf,
  deleteSession,
  editSession,
  formatLength,
  lengthOf,
  logClimb,
  sessionById,
  setNotes,
  timeOf,
  triesText,
} from './model/sessions';
import {firsts, sessionStats, type Scope} from './model/stats';
import {CLIMB_COMPARE_DAYS} from '../config';
import {href, navigate} from './router';
import {change, undo, useClimb} from './store';
import {
  BLOCK,
  IN_BLOCK,
  Section,
  Segmented,
  SMALL_BUTTON,
  SubScreen,
  Swatch,
} from './ui';

/**
 * A finished session: its climbs as they went, which can be changed, its
 * notes, and how it compares with your usual session.
 */
export function SummaryView({id}: {id: string}) {
  const data = useClimb(s => s.data);
  const [scope, setScope] = useState<Scope>('all');
  const [editing, setEditing] = useState<string>();
  const [editingSession, setEditingSession] = useState(false);
  const [adding, setAdding] = useState(false);
  const session = sessionById(data, id);
  if (!session)
    return (
      <SubScreen title="Session" back={{name: 'history'}}>
        <p className="px-4 pt-6 text-dim">
          This session isn&apos;t in the log.
        </p>
      </SubScreen>
    );
  if (session.end === undefined)
    return (
      <SubScreen title="Session" back={{name: 'today'}}>
        <p className="px-4 pt-6 text-dim">
          This session is still running:{' '}
          <a href={href({name: 'session'})} className="text-accent">
            back to it
          </a>
          .
        </p>
      </SubScreen>
    );
  const place = placeById(data, session.placeId);
  const system = systemOf(settingsOf(data));
  const stats = sessionStats(data, session, scope, system);
  const news = firsts(data, session, system);
  const n = stats.climbs.now;
  const grades = scale(system);
  const rank = (g: string | undefined) => (g ? grades.indexOf(g) : -1);
  const since = shortDate(addDays(dayOf(session), -CLIMB_COMPARE_DAYS)).replace(
    /^\w+ /,
    '',
  );
  const avg = (v: number | null) =>
    v === null ? 'no average' : `avg ${num(v)}`;
  const climb = session.climbs.find(c => c.id === editing);

  return (
    <SubScreen title="Session" back={{name: 'history'}}>
      <div className="px-4 pt-2">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] text-dim">
              {shortDate(dayOf(session))} · {place?.name ?? 'Unknown place'} ·{' '}
              {timeOf(session.start)}–{timeOf(session.end)}
            </div>
            <div className="text-[22px] font-semibold text-strong">
              {n} climb{n === 1 ? '' : 's'} in {formatLength(lengthOf(session))}
            </div>
          </div>
          <button
            type="button"
            className={SMALL_BUTTON}
            onClick={() => setEditingSession(true)}
          >
            <Pencil size={15} aria-hidden /> Edit
          </button>
        </div>
        {news.length > 0 && (
          <div className="mt-3 flex items-center gap-3 rounded-3xl bg-accent/15 p-4">
            <Trophy size={22} className="shrink-0 text-accent" aria-hidden />
            <div>
              <div className="font-medium text-strong">{news[0]}</div>
              {news.slice(1).map(t => (
                <div key={t} className="text-[13px] text-dim">
                  and {t[0].toLowerCase() + t.slice(1)}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <Section title="By grade, against an average session">
        <div className="mb-3 flex">
          <Segmented<Scope>
            label="Compare with"
            options={[
              {value: 'all', label: 'All gyms'},
              {value: 'place', label: `Only ${place?.name ?? 'here'}`},
            ]}
            value={scope}
            onChange={setScope}
          />
        </div>
        <div className={`p-4 ${BLOCK}`}>
          <NowVsPast
            rows={stats.rows}
            nowLabel="This session"
            pastLabel={`Average session, last ${CLIMB_COMPARE_DAYS} days`}
          />
          <p className="mt-2 text-[12px] text-dim">
            {stats.sessions
              ? `The average of your ${stats.sessions} session${stats.sessions === 1 ? '' : 's'}${scope === 'place' ? ` at ${place?.name}` : ''} since ${since}.`
              : `No sessions${scope === 'place' ? ` at ${place?.name}` : ''} in the ${CLIMB_COMPARE_DAYS} days before to compare with.`}
          </p>
        </div>
      </Section>
      <Section title="Numbers, against the same average">
        <div className="grid grid-cols-2 gap-2">
          <Tile
            label="Climbs"
            value={n}
            was={avg(stats.climbs.avg)}
            trend={trendOf(n, stats.climbs.avg)}
          />
          <Tile
            label="Hardest"
            value={stats.hardest.now ?? '–'}
            was={stats.hardest.avg ? `avg ${stats.hardest.avg}` : 'no average'}
            trend={
              stats.hardest.avg
                ? trendOf(rank(stats.hardest.now), rank(stats.hardest.avg))
                : undefined
            }
          />
          <Tile
            label="Flashed"
            value={stats.flashed.now}
            was={avg(stats.flashed.avg)}
            trend={trendOf(stats.flashed.now, stats.flashed.avg)}
          />
          <Tile
            label="Tries per climb"
            value={num(Math.round(stats.triesPerClimb.now * 10) / 10)}
            was={
              stats.triesPerClimb.avg === null
                ? 'no average'
                : `avg ${num(Math.round(stats.triesPerClimb.avg * 10) / 10)}`
            }
            trend={trendOf(
              Math.round(stats.triesPerClimb.now * 10),
              stats.triesPerClimb.avg === null
                ? null
                : Math.round(stats.triesPerClimb.avg * 10),
            )}
            better="down"
          />
        </div>
      </Section>
      <Section
        title="Climbs"
        more={
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center gap-1 text-[14px] text-accent"
          >
            <Plus size={15} aria-hidden /> climbs
          </button>
        }
      >
        <Timeline session={session} place={place} onOpen={setEditing} />
      </Section>
      <Section title="Notes">
        <Notes key={session.notes} id={session.id} notes={session.notes} />
      </Section>
      <div className="px-4 pt-6">
        <button
          type="button"
          className={`${SMALL_BUTTON} text-danger`}
          onClick={() => {
            change(
              d => deleteSession(d, session.id),
              `Deleted the session of ${shortDate(dayOf(session))}`,
            );
            navigate({name: 'today'});
          }}
        >
          <Trash2 size={16} aria-hidden /> Delete this session
        </button>
      </div>
      <div className="px-4 pt-6">
        <button
          type="button"
          onClick={() => navigate({name: 'today'})}
          className="flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-[16px] font-semibold text-on-accent"
        >
          Done
        </button>
      </div>
      {climb && (
        <ClimbSheet
          climb={climb}
          place={place}
          grades={buttons(settingsOf(data))}
          system={system}
          onClose={() => setEditing(undefined)}
        />
      )}
      {adding && (
        <AddClimbs session={session} onClose={() => setAdding(false)} />
      )}
      {editingSession && (
        <SessionSheet
          session={session}
          places={data.places.filter(
            p => !p.archived || p.id === session.placeId,
          )}
          onClose={() => setEditingSession(false)}
        />
      )}
    </SubScreen>
  );
}

/**
 * Climbs forgotten during the session, logged like then. They go in when it
 * finished; a climb's own time can be set in its editor.
 */
function AddClimbs({session, onClose}: {session: Session; onClose(): void}) {
  const settings = useClimb(s => settingsOf(s.data));
  // How many there were, to offer Undo only for those added here.
  const [before] = useState(session.climbs.length);
  const added = session.climbs.length - before;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const log = (grade: string, tries: number) => {
    const at = session.end ? timestampDate(session.end) : new Date();
    change(
      d =>
        logClimb(
          d,
          session.id,
          gradeOf(systemOf(settings), grade),
          tries,
          at,
        )[0],
      loggedText(grade, tries),
    );
  };
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Add climbs"
        className="max-h-full overflow-y-auto rounded-t-[28px] bg-panel px-4 pt-3 pb-5 shadow-2xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <div className="mb-3 flex h-10 items-center">
          <h2 className="flex-1 text-[17px] font-semibold text-strong">
            {added > 0 ? `${added} added` : 'Add climbs'}
          </h2>
          {added > 0 && (
            <button
              type="button"
              onClick={undo}
              className="flex h-10 items-center gap-1.5 rounded-full px-3 text-[14px] text-accent"
            >
              <Undo2 size={16} aria-hidden /> Undo
            </button>
          )}
        </div>
        <LogPanel settings={settings} climbs={session.climbs} onLog={log} />
        <button
          type="button"
          onClick={onClose}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-[16px] font-semibold text-on-accent"
        >
          Done
        </button>
      </div>
    </div>
  );
}

/** The time column, the rail with its dot, and what happened then. */
function Moment({
  time,
  dot,
  first = false,
  last = false,
  children,
}: {
  time: string;
  dot: ReactNode;
  first?: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[4rem_1.5rem_1fr] items-start">
      <span className="pt-3 pl-4 text-[13px] text-dim tabular-nums">
        {time}
      </span>
      <span className="relative flex justify-center self-stretch">
        <span
          aria-hidden
          className={`absolute left-1/2 w-0.5 -translate-x-1/2 bg-line ${first ? 'top-5' : 'top-0'} ${last ? 'h-5' : 'bottom-0'}`}
        />
        <span aria-hidden className="relative mt-[15px]">
          {dot}
        </span>
      </span>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

/** The session as it went: started, each climb in order, finished. */
function Timeline({
  session,
  place,
  onOpen,
}: {
  session: Session;
  place: Place | undefined;
  onOpen(id: string): void;
}) {
  const ms = (c: Climb) => (c.at ? timestampMs(c.at) : 0);
  const climbs = [...session.climbs].sort((a, b) => ms(a) - ms(b));
  const mark = (
    <span className="block h-3 w-3 rounded-full border-2 border-dim bg-raised" />
  );
  return (
    <ol className={`py-1 ${BLOCK}`}>
      <Moment time={timeOf(session.start)} dot={mark} first>
        <div className="py-2.5 pr-4 text-[14px] text-dim">
          Started at {place?.name ?? 'the gym'}
        </div>
      </Moment>
      {climbs.map(c => {
        const colour = place?.colours.find(x => x.id === c.colourId);
        const flash = c.tries <= 1;
        return (
          <Moment
            key={c.id}
            time={timeOf(c.at)}
            dot={
              <span
                className={`block h-3 w-3 rounded-full ${flash ? 'bg-accent' : 'bg-fg/50'}`}
              />
            }
          >
            <button
              type="button"
              onClick={() => onOpen(c.id)}
              className="w-full py-2 pr-4 text-left"
            >
              <span className="flex items-center gap-2">
                <span className="text-[17px] font-semibold text-strong">
                  {labelOf(c.grade)}
                </span>
                {flash ? (
                  <span className="flex items-center gap-1 text-[14px] text-accent">
                    <Zap size={13} aria-hidden /> flash
                  </span>
                ) : (
                  <span className="text-[14px] text-fg">
                    {triesText(c.tries)}
                  </span>
                )}
                {colour && <Swatch hex={colour.hex} size="h-3.5 w-3.5" />}
                <span className="min-w-0 truncate text-[14px] text-dim">
                  {c.name}
                </span>
              </span>
              {c.comment && (
                <span className="block text-[14px] text-dim">{c.comment}</span>
              )}
            </button>
          </Moment>
        );
      })}
      <Moment time={timeOf(session.end)} dot={mark} last>
        <div className="py-2.5 pr-4 text-[14px] text-dim">
          Finished · {formatLength(lengthOf(session))}
        </div>
      </Moment>
    </ol>
  );
}

/** Where and when a session was, to correct it afterwards. */
function SessionSheet({
  session,
  places,
  onClose,
}: {
  session: Session;
  places: Place[];
  onClose(): void;
}) {
  const [placeId, setPlaceId] = useState(session.placeId);
  const [start, setStart] = useState(timeOf(session.start));
  const [end, setEnd] = useState(timeOf(session.end));
  const [error, setError] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const save = () => {
    const day = dayOf(session);
    const from = atTime(day, start);
    let to = atTime(day, end);
    if (!from || !to) {
      setError('Times look like 18:30.');
      return;
    }
    // Past midnight.
    if (to <= from) to = new Date(to.getTime() + 86_400_000);
    change(
      d =>
        editSession(d, session.id, {
          placeId,
          start: timestampFromDate(from),
          end: timestampFromDate(to),
        }),
      'Session changed',
    );
    onClose();
  };
  const field = `h-12 w-full px-4 text-[16px] text-strong ${IN_BLOCK}`;
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label="Edit the session"
        className="rounded-t-[28px] bg-panel px-4 pt-3 pb-5 shadow-2xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <h2 className="mb-3 text-[17px] font-semibold text-strong">
          {shortDate(dayOf(session))}
        </h2>
        <div className="mb-1 text-[12px] text-dim">Gym</div>
        <select
          aria-label="Gym"
          value={placeId}
          onChange={e => setPlaceId(e.target.value)}
          className={field}
        >
          {places.map(p => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label>
            <span className="mb-1 block text-[12px] text-dim">Started</span>
            <input
              value={start}
              inputMode="numeric"
              aria-label="Started"
              onChange={e => setStart(e.target.value)}
              className={`${field} tabular-nums`}
            />
          </label>
          <label>
            <span className="mb-1 block text-[12px] text-dim">Finished</span>
            <input
              value={end}
              inputMode="numeric"
              aria-label="Finished"
              onChange={e => setEnd(e.target.value)}
              className={`${field} tabular-nums`}
            />
          </label>
        </div>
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

function Notes({id, notes}: {id: string; notes: string}) {
  const [text, setText] = useState(notes);
  return (
    <textarea
      value={text}
      aria-label="Notes"
      rows={3}
      onChange={e => setText(e.target.value)}
      onBlur={() => text !== notes && change(d => setNotes(d, id, text))}
      placeholder="How it went, a problem to come back to…"
      className="w-full resize-none rounded-2xl bg-raised px-4 py-3 text-[15px] text-strong placeholder:text-dim"
    />
  );
}
