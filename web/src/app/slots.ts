/**
 * Pure helpers for the day view. The API stores and returns slot times as
 * ISO strings in the venue's own clock (UTC offset +00:00 in the demo), so
 * the page reads the wall-clock part of the string instead of converting it
 * to the browser's time zone: 19:00 booked is 19:00 shown, wherever the
 * person opening the page happens to be.
 */

/** First and last start hour the floor view offers (each slot is one hour). */
export const SERVICE_HOURS = { first: 12, last: 22 } as const;

export interface DaySlot {
  /** "19:00" */
  time: string;
  booked: boolean;
}

/** "2026-12-15T19:00:00+00:00" -> "19:00" */
export function wallClockTime(iso: string): string {
  return iso.slice(11, 16);
}

/** "2026-12-15T19:00:00+00:00" -> "2026-12-15" */
export function wallClockDate(iso: string): string {
  return iso.slice(0, 10);
}

/** The hourly slots of one service day, each marked booked or free. */
export function buildDaySlots(bookedStarts: readonly string[]): DaySlot[] {
  const taken = new Set(bookedStarts.map((iso) => wallClockTime(iso).slice(0, 2)));
  const slots: DaySlot[] = [];
  for (let hour = SERVICE_HOURS.first; hour <= SERVICE_HOURS.last; hour++) {
    const hh = String(hour).padStart(2, '0');
    slots.push({ time: `${hh}:00`, booked: taken.has(hh) });
  }
  return slots;
}

/** Start and end of a one-hour slot as the naive local strings the API takes. */
export function slotRange(date: string, time: string): { start: string; end: string } {
  const [y, m, d] = date.split('-').map(Number);
  const hour = Number(time.slice(0, 2));
  const end = new Date(Date.UTC(y, m - 1, d, hour + 1));
  const endDate = end.toISOString().slice(0, 10);
  const endTime = end.toISOString().slice(11, 16);
  return { start: `${date}T${time}:00`, end: `${endDate}T${endTime}:00` };
}

/** Today's date in the browser's own calendar, as YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Move a YYYY-MM-DD date by whole days. */
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** "2026-12-15" -> "Tue, 15 Dec 2026" */
export function longDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
