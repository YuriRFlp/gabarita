import { describe, expect, it } from 'vitest';
import { formatCalendarDay, formatShare, plural } from './format';

describe('formatShare', () => {
  it.each([
    [0.98, '98%'],
    [0.89, '89%'],
    [0.28, '28%'],
    [0.07, '7%'],
    [0.025, '2,5%'],
    [0.015, '1,5%'],
    [0.0125, '1,3%'],
    [0.6675, '66,8%'],
    [1, '100%'],
    [0, '0%'],
  ])('formats %s as "%s"', (value, text) => {
    expect(formatShare(value).replace(/\s/g, '')).toBe(text);
  });
});

describe('formatCalendarDay', () => {
  it('writes the day as dd/mm/aaaa, whatever the time zone', () => {
    expect(formatCalendarDay('2027-01-31')).toBe('31/01/2027');
  });
});

describe('plural', () => {
  it.each([
    [0, '0 cargos'],
    [1, '1 cargo'],
    [2, '2 cargos'],
  ])('writes %i as "%s"', (count, text) => {
    expect(plural(count, 'cargo', 'cargos')).toBe(text);
  });
});
