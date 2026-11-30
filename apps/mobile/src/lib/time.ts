import { TZDate } from '@date-fns/tz';
import { addDays, formatISO } from 'date-fns';
import type { Weekday } from '@gymhub/contract';

// NFR-07: all times are in the hub's timezone, never the device's. These helpers are used by
// MockApi (as the backend would) and by display formatting. DST-safe: wall-clock times are
// converted through the IANA zone, never by adding fixed offsets.

const WEEKDAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** ISO 8601 with the zone's offset, e.g. 2027-07-03T18:00:00+02:00. */
export function toZonedIso(date: Date | number, tz: string): string {
  return formatISO(new TZDate(+date, tz));
}

/** Calendar date (YYYY-MM-DD) of an instant in the zone. */
export function zonedDateString(date: Date | number, tz: string): string {
  return formatISO(new TZDate(+date, tz), { representation: 'date' });
}

/** The instant for a local wall-clock time on a date in the zone. "24:00" = next day 00:00. */
export function zonedInstant(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  if (hh === 24) return new Date(new TZDate(y, m - 1, d + 1, 0, mm, tz).getTime());
  return new Date(new TZDate(y, m - 1, d, hh, mm, tz).getTime());
}

export function zonedWeekday(date: string, tz: string): Weekday {
  return WEEKDAYS[new TZDate(zonedInstant(date, '12:00', tz), tz).getDay()]!;
}

/** Local hour (0–23) of an instant in the zone. */
export function zonedHour(date: Date | number, tz: string): number {
  return new TZDate(+date, tz).getHours();
}

export function addDaysToDateString(date: string, days: number, tz: string): string {
  return zonedDateString(addDays(new TZDate(zonedInstant(date, '12:00', tz), tz), days), tz);
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
