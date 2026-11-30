import { slotStartsForDate } from '@/api/mock/rules';
import {
  addDaysToDateString,
  toZonedIso,
  zonedDateString,
  zonedInstant,
  zonedWeekday,
} from './time';

const TZ = 'Europe/Zurich';
const allDay = { sun: { open: '00:00', close: '24:00' } } as const;
const hubHours = { sun: { open: '06:00', close: '24:00' } } as const;

describe('hub time (NFR-07)', () => {
  it('formats instants with the zone offset', () => {
    expect(toZonedIso(new Date('2027-07-03T16:00:00Z'), TZ)).toBe('2027-07-03T18:00:00+02:00');
    expect(toZonedIso(new Date('2027-01-03T17:00:00Z'), TZ)).toBe('2027-01-03T18:00:00+01:00');
  });

  it('uses the hub date, not the device date, around midnight', () => {
    // 23:30 UTC on 3 Jul is already 4 Jul in Zürich.
    expect(zonedDateString(new Date('2027-07-03T23:30:00Z'), TZ)).toBe('2027-07-04');
  });

  it('resolves 24:00 as next-day midnight', () => {
    expect(toZonedIso(zonedInstant('2027-07-03', '24:00', TZ), TZ)).toBe(
      '2027-07-04T00:00:00+02:00',
    );
  });

  it('knows weekdays and adds days across DST', () => {
    expect(zonedWeekday('2027-03-28', TZ)).toBe('sun');
    expect(addDaysToDateString('2027-03-27', 1, TZ)).toBe('2027-03-28');
    expect(addDaysToDateString('2027-10-30', 2, TZ)).toBe('2027-11-01');
  });

  it('DST spring-forward day has 23 hourly slots in a 24 h day; hub hours keep 18', () => {
    const spring = slotStartsForDate('2027-03-28', TZ, allDay, 60);
    expect(spring).toHaveLength(23);
    const hub = slotStartsForDate('2027-03-28', TZ, hubHours, 60);
    expect(hub).toHaveLength(18);
    expect(toZonedIso(hub[0]!, TZ)).toBe('2027-03-28T06:00:00+02:00');
    expect(toZonedIso(hub[17]!, TZ)).toBe('2027-03-28T23:00:00+02:00');
  });

  it('DST fall-back day has 25 hourly slots in a 24 h day; hub hours keep 18', () => {
    expect(slotStartsForDate('2027-10-31', TZ, allDay, 60)).toHaveLength(25);
    const hub = slotStartsForDate('2027-10-31', TZ, hubHours, 60);
    expect(hub).toHaveLength(18);
    expect(toZonedIso(hub[0]!, TZ)).toBe('2027-10-31T06:00:00+01:00');
  });
});
