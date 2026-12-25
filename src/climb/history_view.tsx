import {ChevronRight, History, Plus, Timer} from 'lucide-react';
import {useState} from 'react';
import {CLIMB_HISTORY_WEEKS} from '../config';
import {num} from './charts';
import {settingsOf, type GradeSystem, type Session} from './model/data';
import {monthName, shortDate, today} from './model/dates';
import {systemOf} from './model/grades';
import {placeById} from './model/places';
import {
  climbsOf,
  dayOf,
  formatLength,
  hardest,
  lengthOf,
  timeOf,
} from './model/sessions';
import {sessionsByMonth, sessionsPerWeek} from './model/stats';
import {href} from './router';
import {SessionSheet} from './session_sheet';
import {useClimb} from './store';
import {Empty, LIST, Section, TabScreen} from './ui';

export function HistoryView() {
  const data = useClimb(s => s.data);
  const months = sessionsByMonth(data);
  const [adding, setAdding] = useState(false);
  if (!months.length)
    return (
      <TabScreen tab="history" title="History">
        <Empty icon={History} title="No sessions yet">
          <p>Every session you finish is listed here.</p>
          {data.places.some(p => !p.archived) && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="mt-4 text-accent"
            >
              Add a past session
            </button>
          )}
        </Empty>
        {adding && <SessionSheet onClose={() => setAdding(false)} />}
      </TabScreen>
    );
  const weeks = sessionsPerWeek(data, today(), CLIMB_HISTORY_WEEKS);
  const most = Math.max(1, ...weeks.map(w => w.count));
  const average = weeks.reduce((n, w) => n + w.count, 0) / weeks.length;
  const year = today().slice(0, 4);
  const system = systemOf(settingsOf(data));
  return (
    <TabScreen tab="history" title="History">
      <div className="px-4 pt-3">
        <div className="flex items-baseline">
          <span className="text-[22px] font-semibold text-strong tabular-nums">
            {num(Math.round(average * 10) / 10)}
          </span>
          <span className="ml-1.5 flex-1 text-[13px] text-dim">
            sessions a week, the last {CLIMB_HISTORY_WEEKS} weeks
          </span>
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center gap-1 text-[14px] text-accent"
          >
            <Plus size={15} aria-hidden /> session
          </button>
        </div>
        <div
          className="mt-1 flex h-16 items-end gap-1.5"
          role="img"
          aria-label={`Sessions a week: ${weeks.map(w => w.count).join(', ')}`}
        >
          {weeks.map((w, i) => (
            <span
              key={w.from}
              className="flex h-full flex-1 flex-col items-center justify-end"
            >
              <span className="text-[11px] text-dim tabular-nums">
                {w.count || ''}
              </span>
              <span
                className={`w-full rounded-t-[4px] ${i === weeks.length - 1 ? 'bg-accent' : 'bg-dim/50'}`}
                style={{height: `${w.count ? (w.count / most) * 75 : 3}%`}}
              />
            </span>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-dim">
          <span>{shortDate(weeks[0].from).replace(/^\w+ /, '')}</span>
          <span>this week</span>
        </div>
      </div>
      {months.map(({month, sessions}) => (
        <Section
          key={month}
          title={`${monthName(Number(month.slice(5)) - 1)}${month.startsWith(year) ? '' : ` ${month.slice(0, 4)}`}`}
          more={<MonthTotals sessions={sessions} system={system} />}
        >
          <ul className={LIST}>
            {sessions.map(s => (
              <SessionRow key={s.id} session={s} />
            ))}
          </ul>
        </Section>
      ))}
      {adding && <SessionSheet onClose={() => setAdding(false)} />}
    </TabScreen>
  );
}

/** A session in a list: its day, gym, length, climbs and hardest grade. */
export function SessionRow({session}: {session: Session}) {
  const data = useClimb(s => s.data);
  const place = placeById(data, session.placeId);
  const climbs = climbsOf(data, session.id);
  const flashed = climbs.filter(c => c.tries <= 1).length;
  const top = hardest(climbs, systemOf(settingsOf(data)));
  const running = session.end === undefined;
  const [day, date] = shortDate(dayOf(session)).split(' ');
  return (
    <li>
      <a
        href={href(
          running ? {name: 'session'} : {name: 'summary', id: session.id},
        )}
        className="flex min-h-16 items-center gap-3 px-4 py-2"
      >
        <div className="w-10 text-center leading-tight">
          <div className="text-[12px] text-dim">{day}</div>
          <div className="text-[20px] font-semibold text-strong">{date}</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-strong">
            {place?.name ?? 'Unknown place'}
          </div>
          <div className="text-[14px] text-dim">
            {running ? (
              <span className="inline-flex items-center gap-1 text-accent">
                <Timer size={13} aria-hidden /> running since{' '}
                {timeOf(session.start)}
              </span>
            ) : (
              <>
                {formatLength(lengthOf(session))} · {climbs.length} climb
                {climbs.length === 1 ? '' : 's'} · {flashed} flashed
              </>
            )}
          </div>
        </div>
        {top && (
          <span className="text-right leading-tight">
            <span className="block text-[11px] text-dim">hardest</span>
            <span className="font-semibold text-strong">{top}</span>
          </span>
        )}
        <ChevronRight size={18} className="text-dim" aria-hidden />
      </a>
    </li>
  );
}

/** A month's sessions, climbs and hardest grade, beside its name. */
function MonthTotals({
  sessions,
  system,
}: {
  sessions: Session[];
  system: GradeSystem;
}) {
  const climbs = sessions.flatMap(s => s.climbs);
  const top = hardest(climbs, system);
  return (
    <span className="text-[13px] text-dim tabular-nums">
      {sessions.length} session{sessions.length === 1 ? '' : 's'} ·{' '}
      {climbs.length} climb{climbs.length === 1 ? '' : 's'}
      {top && ` · ${top}`}
    </span>
  );
}
