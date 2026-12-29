import { describe, expect, it } from 'vitest';
import { staleExams } from './stale-exams';

const TODAY = '2027-03-31';

describe('SPEC-008 CA-3 — exams with an old verification date', () => {
  it('lists an exam verified 91 days ago and leaves out the one verified 90 days ago', () => {
    const exams = [
      { id: 'at_limit', verifiedAt: '2026-12-31' },
      { id: 'over_limit', verifiedAt: '2026-12-30' },
    ];

    expect(staleExams(exams, TODAY, 90)).toEqual([{ examId: 'over_limit', ageDays: 91 }]);
  });

  it('orders from the oldest, with the never verified first and ties by id', () => {
    const exams = [
      { id: 'recent', verifiedAt: '2026-12-01' },
      { id: 'tie_b', verifiedAt: '2026-06-01' },
      { id: 'never', verifiedAt: null },
      { id: 'tie_a', verifiedAt: '2026-06-01' },
    ];

    const result = staleExams(exams, TODAY, 90);

    expect(result.map((exam) => exam.examId)).toEqual(['never', 'tie_a', 'tie_b', 'recent']);
    expect(result[0]).toEqual({ examId: 'never', ageDays: null });
  });

  it('returns nothing when every exam is up to date', () => {
    expect(staleExams([{ id: 'today', verifiedAt: TODAY }], TODAY, 90)).toEqual([]);
  });
});
