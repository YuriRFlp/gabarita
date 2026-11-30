import { describe, expect, it } from 'vitest';
import { outdatedMarkFormSchema } from './outdated-mark-schema';

const QUESTION_ID = '8a3c0e1e-0000-4000-8000-000000000001';

describe('outdatedMarkFormSchema — CA-68 (shape)', () => {
  it('accepts a mark with reason and replacement, trimmed', () => {
    expect(
      outdatedMarkFormSchema.parse({
        questionId: QUESTION_ID,
        intent: 'mark',
        reason: '  Cobra a NF-1:2013 ',
        replacedBy: ' NF-1:2022',
      }),
    ).toEqual({
      questionId: QUESTION_ID,
      intent: 'mark',
      reason: 'Cobra a NF-1:2013',
      replacedBy: 'NF-1:2022',
    });
  });

  it('accepts unmark without reason nor replacement', () => {
    expect(
      outdatedMarkFormSchema.safeParse({ questionId: QUESTION_ID, intent: 'unmark' }).success,
    ).toBe(true);
  });

  it('rejects an unknown intent, a question id that is not a uuid and texts above the limits', () => {
    expect(
      outdatedMarkFormSchema.safeParse({ questionId: QUESTION_ID, intent: 'delete' }).success,
    ).toBe(false);
    expect(outdatedMarkFormSchema.safeParse({ questionId: '42', intent: 'unmark' }).success).toBe(
      false,
    );
    expect(
      outdatedMarkFormSchema.safeParse({
        questionId: QUESTION_ID,
        intent: 'mark',
        reason: 'r'.repeat(501),
      }).success,
    ).toBe(false);
    expect(
      outdatedMarkFormSchema.safeParse({
        questionId: QUESTION_ID,
        intent: 'mark',
        replacedBy: 'n'.repeat(201),
      }).success,
    ).toBe(false);
  });
});
