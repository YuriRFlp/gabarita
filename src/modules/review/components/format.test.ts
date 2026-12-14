import { describe, expect, it } from 'vitest';
import { describeLastAnswer, formatCalendarDay, formatClock } from './format';

const answeredAt = new Date('2026-12-13T02:30:00Z');

describe('review formatting', () => {
  it('shows the clock and the days in Brasília', () => {
    expect(formatClock(new Date('2026-12-15T12:21:00Z'))).toBe('09h21');
    expect(formatCalendarDay('2026-12-16')).toBe('16/12/2026');
  });

  it.each([
    [{ answer: 'B', correct: true, confidence: 'guess' as const }, 'B, certa, com chute'],
    [{ answer: 'D', correct: false, confidence: 'certain' as const }, 'D, errada, com certeza'],
    [{ answer: 'A', correct: false, confidence: null }, 'A, errada'],
    [{ answer: null, correct: null, confidence: null }, 'em branco'],
  ])('describes the last answer %o', (answer, expected) => {
    expect(describeLastAnswer({ ...answer, answeredAt }, (letter) => letter)).toBe(
      `Sua última resposta: ${expected}, em 12/12/2026`,
    );
  });
});
