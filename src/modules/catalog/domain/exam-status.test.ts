import { describe, expect, it } from 'vitest';
import { EXAM_STATUSES } from './catalog-types';
import { examStatusOrder, isExamOver, isNoticePublished } from './exam-status';

describe('SPEC-008 CA-1 — exam status', () => {
  it('orders the statuses from expected to result_published', () => {
    const order = [
      'expected',
      'authorized',
      'board_defined',
      'notice_published',
      'exam_taken',
      'result_published',
    ] as const;
    expect(order.map(examStatusOrder)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('has a published notice from notice_published on', () => {
    expect(EXAM_STATUSES.filter(isNoticePublished)).toEqual([
      'notice_published',
      'exam_taken',
      'result_published',
    ]);
  });

  it.each([
    ['the day before the exam', '2027-01-30', false],
    ['the day of the exam', '2027-01-31', false],
    ['the day after the exam', '2027-02-01', true],
  ])('%s: over = %s', (_label, today, over) => {
    expect(isExamOver({ examDate: '2027-01-31' }, { status: 'notice_published' }, today)).toBe(
      over,
    );
  });

  it('is over with exam_taken or later, even without a date or with a future one', () => {
    expect(isExamOver({ examDate: null }, { status: 'exam_taken' }, '2027-01-01')).toBe(true);
    expect(
      isExamOver({ examDate: '2027-12-31' }, { status: 'result_published' }, '2027-01-01'),
    ).toBe(true);
  });

  it('is not over without a date before exam_taken', () => {
    expect(isExamOver({ examDate: null }, { status: 'expected' }, '2027-01-01')).toBe(false);
  });
});
