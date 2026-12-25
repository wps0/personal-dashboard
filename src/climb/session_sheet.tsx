/** @fileoverview Where and when a session was: to correct it, or to log one climbed without the log. */

import {timestampDate} from '@bufbuild/protobuf/wkt';
import {CalendarRange} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {Session} from './model/data';
import {atTime, isoDate, shortDate, today} from './model/dates';
import {
  addPastSession,
  editSession,
  nextPlaceId,
  timeOf,
} from './model/sessions';
import {lastSessions} from './model/stats';
import {navigate} from './router';
import {change, useClimb} from './store';
import {IN_BLOCK} from './ui';

export function SessionSheet({
  session,
  onClose,
}: {
  /** The one to correct; none: a past session to add. */
  session?: Session;
  onClose(): void;
}) {
  const data = useClimb(s => s.data);
  const places = data.places.filter(
    p => !p.archived || p.id === session?.placeId,
  );
  // A new one is likely where and when the last one was.
  const like = session ?? lastSessions(data, 1)[0];
  const [placeId, setPlaceId] = useState(
    session?.placeId ?? nextPlaceId(data) ?? '',
  );
  const [date, setDate] = useState(
    session?.start ? isoDate(timestampDate(session.start)) : today(),
  );
  const [start, setStart] = useState(timeOf(like?.start) || '18:00');
  const [end, setEnd] = useState(timeOf(like?.end) || '20:00');
  const [error, setError] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const save = () => {
    const from = atTime(date, start);
    const to = atTime(date, end);
    if (!from || !to) {
      setError('Times look like 18:30.');
      return;
    }
    // Past midnight.
    if (to <= from) to.setDate(to.getDate() + 1);
    if (from > new Date()) {
      setError('That’s in the future.');
      return;
    }
    if (session) {
      change(
        d => editSession(d, session.id, {placeId, start: from, end: to}),
        'Session changed',
      );
      onClose();
      return;
    }
    let id = '';
    change(
      d => {
        const [next, added] = addPastSession(d, placeId, from, to);
        id = added;
        return next;
      },
      `Added the session of ${shortDate(date)}`,
    );
    navigate({name: 'summary', id});
  };
  const field = `h-12 w-full px-4 text-[16px] text-strong ${IN_BLOCK}`;
  return (
    <div
      className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50"
      onClick={e => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-label={session ? 'Edit the session' : 'Add a past session'}
        className="max-h-full overflow-y-auto rounded-t-[28px] bg-panel px-4 pt-3 pb-5 shadow-2xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
        <h2 className="mb-3 text-[17px] font-semibold text-strong">
          {session
            ? 'Edit the session'
            : 'A session you climbed without the log'}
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
        <div className="mt-4 mb-1 text-[12px] text-dim">Date</div>
        {/* The date in the log's own words, over the native picker. */}
        <div className={`relative flex items-center gap-2 ${field}`}>
          <CalendarRange size={16} className="text-dim" aria-hidden />
          {shortDate(date)} {date.slice(0, 4)}
          <input
            type="date"
            aria-label="Date"
            value={date}
            max={today()}
            onClick={e => e.currentTarget.showPicker?.()}
            onChange={e => e.target.value && setDate(e.target.value)}
            className="absolute inset-0 opacity-0"
          />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {(
            [
              ['Started', start, setStart],
              ['Finished', end, setEnd],
            ] as const
          ).map(([label, value, set]) => (
            <label key={label}>
              <span className="mb-1 block text-[12px] text-dim">{label}</span>
              <input
                value={value}
                inputMode="numeric"
                onChange={e => set(e.target.value)}
                className={`${field} tabular-nums`}
              />
            </label>
          ))}
        </div>
        {error && <p className="mt-2 text-[14px] text-danger">{error}</p>}
        <button
          type="button"
          onClick={save}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-[16px] font-semibold text-on-accent"
        >
          {session ? 'Save' : 'Add, then its climbs'}
        </button>
      </div>
    </div>
  );
}
