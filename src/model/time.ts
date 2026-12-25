/** `HH:MM` → minutes since midnight. */
export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Minutes since midnight → `HH:MM` (clamped to the day). */
export function fromMinutes(min: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * An end time at midnight, the end of its day, as it's stored: a time of day
 * can't be 24:00, so 23:59 stands for it. Shown and typed as 00:00.
 */
export const MIDNIGHT_END = '23:59';

/** An end time in minutes since midnight: the day's end (23:59) is 24 × 60. */
export function endMinutes(end: string): number {
  return end === MIDNIGHT_END ? 24 * 60 : toMinutes(end);
}

/** Whether a time range ends after midnight: its end is before its start. */
export function endsNextDay(range: {start: string; end: string}): boolean {
  return endMinutes(range.end) < toMinutes(range.start);
}

/** An end time as shown: "00:00" for the day's end, stored as 23:59. */
export function showEnd(end: string): string {
  return end === MIDNIGHT_END ? '00:00' : end;
}

/**
 * Minutes since midnight as a shown end time: the day's end is "00:00", and
 * later is a time of the next day.
 */
export function endLabel(min: number): string {
  const day = 24 * 60;
  if (min > day) return fromMinutes(min - day);
  return min >= day - 1 ? '00:00' : fromMinutes(min);
}

/**
 * A time of day as typed: "9", "930", "0930", "9:30", "09:30" or "9.30".
 * `HH:MM`, or null if it isn't a time of day.
 */
export function parseTime(text: string): string | null {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(text.replace(/\s+/g, ''));
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return null;
  return fromMinutes(h * 60 + min);
}

/**
 * A time range with its start moved to `start`, keeping its length (at least
 * 15 min) as far as the day allows, like Google Calendar. An end of 23:59
 * means midnight.
 */
export function moveStart(
  range: {start: string; end: string},
  start: string,
): {start: string; end: string} {
  const len = Math.max(15, endMinutes(range.end) - toMinutes(range.start));
  return {start, end: fromMinutes(toMinutes(start) + len)};
}

/**
 * Like `moveStart`, for a range that may end after midnight (an event's):
 * keeps its length, ending the next day if it has to.
 */
export function moveStartOvernight(
  range: {start: string; end: string},
  start: string,
): {start: string; end: string} {
  const day = 24 * 60;
  const diff = endMinutes(range.end) - toMinutes(range.start);
  // It stays under a day long.
  const len = diff === day ? day - 15 : (diff + day) % day || 15;
  const end = toMinutes(start) + len;
  return {start, end: fromMinutes(end > day ? end - day : end)};
}

export function snap(min: number, step = 15): number {
  return Math.round(min / step) * step;
}

/** The 15-minute slots covered by a selection from minute `a` to `b`, as [start, end). Always at least one slot. */
export function slotRange(a: number, b: number): [number, number] {
  const first = Math.floor(Math.min(a, b) / 15);
  const last = Math.min(Math.floor(Math.max(a, b) / 15), (24 * 60) / 15 - 1);
  return [first * 15, (last + 1) * 15];
}

interface Span {
  id: string;
  start: number;
  end: number;
}

/**
 * Side-by-side layout for overlapping blocks in one day column: each block gets
 * a lane, and every block in an overlapping cluster shares the cluster's lane count.
 */
export function layoutSpans(
  spans: Span[],
): Map<string, {lane: number; lanes: number}> {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = new Map<string, {lane: number; lanes: number}>();
  let cluster: {id: string; lane: number}[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const closeCluster = () => {
    for (const c of cluster)
      out.set(c.id, {lane: c.lane, lanes: laneEnds.length});
    cluster = [];
    laneEnds = [];
  };

  for (const s of sorted) {
    if (s.start >= clusterEnd) closeCluster();
    let lane = laneEnds.findIndex(end => end <= s.start);
    if (lane === -1) lane = laneEnds.push(s.end) - 1;
    else laneEnds[lane] = s.end;
    cluster.push({id: s.id, lane});
    clusterEnd = Math.max(clusterEnd, s.end);
  }
  closeCluster();
  return out;
}
