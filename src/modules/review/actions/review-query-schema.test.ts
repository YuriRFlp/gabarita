import { describe, expect, it } from 'vitest';
import { reviewQuerySchema } from './review-query-schema';

const CARD = '3f1a0c52-6c1e-4a53-9d8e-0d8f6a2b1c11';

describe('reviewQuerySchema', () => {
  it('reads the card, reveal and rated parameters', () => {
    expect(reviewQuerySchema.parse({ card: CARD, reveal: '1', rated: '1' })).toEqual({
      card: CARD,
      reveal: '1',
      rated: '1',
    });
  });

  it('ignores invalid values one by one', () => {
    expect(reviewQuerySchema.parse({ card: 'abc', reveal: ['1'], rated: 'yes' })).toEqual({});
  });
});
