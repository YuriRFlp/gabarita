import { describe, expect, it } from 'vitest';
import { TUTOR_ROUTE, tutorHref, tutoringHref } from './routes';

describe('tutor routes', () => {
  it('points to the selection, with the question of the correction when given (CA-22)', () => {
    expect(tutorHref()).toBe(TUTOR_ROUTE);
    expect(tutorHref('11111111-1111-4111-8111-111111111111')).toBe(
      '/questions/tutor?q=11111111-1111-4111-8111-111111111111',
    );
  });

  it('points to the page of one tutoring', () => {
    expect(tutoringHref('22222222-2222-4222-8222-222222222222')).toBe(
      '/questions/tutor/22222222-2222-4222-8222-222222222222',
    );
  });
});
