import {Play, Square} from 'lucide-react';
import {fmtDuration} from '../format';
import {useMediaQuery, useNow} from '../hooks';
import {isForgotten, minutesRun, nameOf, unassigned} from '../model/timer';
import {useStore} from '../store';
import {currentTimer, toggleTimer} from '../timer';
import {useUi} from '../ui';
import {TimerCard} from './timer_card';
import {Popover, PopoverAnchor, PopoverContent} from './ui/popover';

/**
 * The session timer in the header: one click starts it. While it runs, how
 * long and what for (a click opens its card), and a button to stop it. Time
 * not assigned yet waits behind its count.
 */
export function TimerButton({phone = false}: {phone?: boolean}) {
  // The phone's and the desktop's headers are both in the page; the card
  // belongs under the one that shows.
  const shown = useMediaQuery('(max-width: 639px)') === phone;
  const timer = useStore(s => currentTimer(s.data.timers));
  const waiting = useStore(s => unassigned(s.data.events).length);
  const name = useStore(s => timer && nameOf(timer, s.data.items));
  const open = useUi(s => s.timerCard);
  const setOpen = useUi(s => s.setTimerCard);
  const now = useNow();
  if (!shown) return null;
  const forgotten = !!timer && isForgotten(timer, now);
  const run = timer && fmtDuration(minutesRun(timer, now) / 60);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className="mr-1 flex shrink-0 items-center gap-1">
          {!timer && waiting > 0 && (
            <button
              className="h-7 rounded-md px-2 text-accent hover:bg-accent/10 max-sm:h-9"
              onClick={() => setOpen(!open)}
              title="Timed, but not said yet what for"
            >
              {waiting} to assign
            </button>
          )}
          {!timer ? (
            <button
              className="flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-dim hover:text-fg max-sm:h-9 max-sm:w-9 max-sm:justify-center max-sm:border-0 max-sm:px-0"
              onClick={toggleTimer}
              title="Start timing a session (s)"
              aria-label="Start timer"
            >
              <Play size={phone ? 18 : 13} aria-hidden />
              {!phone && 'Start timer'}
            </button>
          ) : (
            <div className="flex h-7 items-center rounded-md bg-accent/15 text-accent max-sm:h-9">
              <button
                className="flex h-full items-center gap-1.5 rounded-l-md pr-1.5 pl-2.5 hover:bg-accent/10"
                onClick={() => setOpen(!open)}
                title={forgotten ? 'Still running?' : 'What’s it for?'}
              >
                <span
                  aria-hidden
                  className={`h-2 w-2 shrink-0 rounded-full ${forgotten ? 'bg-warn' : 'bg-accent'}`}
                />
                <span className="font-medium whitespace-nowrap tabular-nums">
                  {run === '0h' ? '0m' : run}
                </span>
                {!phone && (
                  <span className="max-w-40 truncate">{name ?? 'Timing'}</span>
                )}
              </button>
              <button
                className="flex h-full items-center rounded-r-md px-2 hover:bg-accent/20 max-sm:px-3"
                onClick={toggleTimer}
                title="Stop (s)"
                aria-label="Stop timer"
              >
                <Square
                  size={phone ? 14 : 11}
                  fill="currentColor"
                  aria-hidden
                />
              </button>
            </div>
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent align="end" sheet aria-label="Session timer">
        <TimerCard timer={timer} now={now} />
      </PopoverContent>
    </Popover>
  );
}
