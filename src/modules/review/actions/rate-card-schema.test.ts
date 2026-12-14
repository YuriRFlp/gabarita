import { describe, expect, it } from 'vitest';
import { rateCardSchema } from './rate-card-schema';

const VALID = {
  cardId: '3f1a0c52-6c1e-4a53-9d8e-0d8f6a2b1c11',
  eventId: '7b2e4d93-1a2f-4c64-8e9f-1e9a7b3c2d22',
  rating: '3',
  expectedLastReview: '2026-12-14T12:00:00.000Z',
};

describe('rateCardSchema — CA-18', () => {
  it.each(['1', '2', '3', '4'])('accepts rating %s', (rating) => {
    expect(rateCardSchema.parse({ ...VALID, rating }).rating).toBe(Number(rating));
  });

  it('accepts an empty expected last review for a card never reviewed', () => {
    expect(rateCardSchema.safeParse({ ...VALID, expectedLastReview: '' }).success).toBe(true);
  });

  it.each([
    ['rating 0', { rating: '0' }],
    ['rating 5', { rating: '5' }],
    ['a fractional rating', { rating: '2.5' }],
    ['a textual rating', { rating: 'good' }],
    ['a missing rating', { rating: undefined }],
    ['a card id that is not a uuid', { cardId: '1' }],
    ['an event id that is not a uuid', { eventId: '' }],
    ['an expected last review that is not an ISO date', { expectedLastReview: '14/12/2026' }],
    ['an extra field', { userId: VALID.cardId }],
  ])('rejects %s', (_name, change) => {
    expect(rateCardSchema.safeParse({ ...VALID, ...change }).success).toBe(false);
  });
});
