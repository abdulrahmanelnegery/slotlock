import { buildDaySlots, longDate, shiftDate, slotRange, wallClockTime } from './slots';

describe('slots', () => {
  it('reads the wall-clock time from the API string', () => {
    expect(wallClockTime('2026-12-15T19:00:00+00:00')).toBe('19:00');
  });

  it('builds the service hours and marks booked ones', () => {
    const slots = buildDaySlots(['2026-12-15T19:00:00+00:00']);
    expect(slots[0].time).toBe('12:00');
    expect(slots[slots.length - 1].time).toBe('22:00');
    expect(slots.filter((s) => s.booked).map((s) => s.time)).toEqual(['19:00']);
  });

  it('ends a slot one hour later, across midnight when needed', () => {
    expect(slotRange('2026-12-15', '20:00')).toEqual({
      start: '2026-12-15T20:00:00',
      end: '2026-12-15T21:00:00',
    });
    expect(slotRange('2026-12-31', '23:00').end).toBe('2027-01-01T00:00:00');
  });

  it('moves and labels dates without time-zone drift', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(longDate('2026-12-15')).toBe('Tue, 15 Dec 2026');
  });
});
