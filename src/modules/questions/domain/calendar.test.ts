import { describe, expect, it } from 'vitest';
import { addDays, calendarDate, calendarYear } from './calendar';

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
});
