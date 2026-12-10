import { describe, expect, it } from 'vitest';
import { addDays, calendarDate, calendarDayStart, calendarYear } from './calendar';

describe('calendar (America/Sao_Paulo)', () => {
  it('gives the Brasília calendar day of an instant', () => {
    expect(calendarDate(new Date('2026-11-21T02:59:00Z'))).toBe('2026-11-20');
    expect(calendarDate(new Date('2026-11-21T03:00:00Z'))).toBe('2026-11-21');
  });

  it('turns the year at midnight in Brasília', () => {
    expect(calendarYear(new Date('2026-01-01T02:30:00Z'))).toBe(2025);
    expect(calendarYear(new Date('2026-01-01T03:00:00Z'))).toBe(2026);
  });

  it('shifts calendar days across months and years', () => {
    expect(addDays('2026-11-20', -29)).toBe('2026-10-22');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('starts a calendar day at midnight in Brasília', () => {
    expect(calendarDayStart('2026-11-30').toISOString()).toBe('2026-11-30T03:00:00.000Z');
  });

  it('starts a summer-time day at midnight UTC−2', () => {
    expect(calendarDayStart('2018-01-15').toISOString()).toBe('2018-01-15T02:00:00.000Z');
  });

  it('starts the day summer time began at 01:00, since midnight was skipped', () => {
    expect(calendarDayStart('2018-11-04').toISOString()).toBe('2018-11-04T03:00:00.000Z');
  });
});
