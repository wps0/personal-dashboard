/**
 * @fileoverview Dates as the log stores them: `YYYY-MM-DD` and `HH:MM`, in
 * local time.
 */

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** `d` as YYYY-MM-DD, in local time. */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The local time of day of `d`. */
export function hhmm(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A typed time of day, "18:30" or "1830", as a local Date on `date`; null if it isn't one. */
export function atTime(date: string, text: string): Date | null {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(text.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(y, mo - 1, d, Number(m[1]), Number(m[2]));
}

/** Today as YYYY-MM-DD, in local time. */
export function today(): string {
  return isoDate(new Date());
}

/** `date` (YYYY-MM-DD) moved by `days`. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + days));
}

/** Days from one date to another, over clock changes too. */
export function daysBetween(from: string, to: string): number {
  const t = (d: string) => {
    const [y, m, day] = d.split('-').map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((t(to) - t(from)) / 86_400_000);
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** "Sat 21 Nov", in English whatever the browser's language. */
export function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return `${DAYS[day]} ${d} ${MONTHS[m - 1]}`;
}

/** Both dates included: "8 to 14 Dec", "29 Nov to 5 Dec", or "8 Dec" for one day. */
export function datesText(from: string, to: string): string {
  const day = (d: string) => shortDate(d).replace(/^\w+ /, '');
  if (from === to) return day(from);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${sameMonth ? Number(from.slice(8)) : day(from)} to ${day(to)}`;
}

/** "Nov 2026"'s month name: "November". */
export function monthName(month: number): string {
  return [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ][month];
}
