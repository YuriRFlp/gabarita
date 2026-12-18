import { describe, expect, it } from 'vitest';
import {
  FINAL_STRETCH_WEEKS,
  daysUntilExam,
  examDateRange,
  examPhase,
  finalStretchDays,
  resolveExamDateOnSave,
  validateExamDate,
} from './exam-date';

const EXAM = '2027-03-10';
const at = (iso: string) => new Date(iso);

describe('daysUntilExam — SPEC-019 CA-1', () => {
  it.each([
    ['2027-03-01T15:00:00Z', 9],
    ['2027-03-10T02:30:00Z', 1],
    ['2027-03-10T03:00:00Z', 0],
    ['2027-03-11T12:00:00Z', -1],
  ])('counts Brasília calendar days at %s', (now, days) => {
    expect(daysUntilExam(EXAM, at(now))).toBe(days);
  });

  it('counts across a year boundary', () => {
    expect(daysUntilExam('2028-01-05', at('2027-12-20T12:00:00Z'))).toBe(16);
  });
});

describe('examPhase — SPEC-019 CA-2', () => {
  const daysBefore = (days: number) =>
    new Date(Date.parse(`${EXAM}T15:00:00Z`) - days * 86_400_000);

  it('has no phase without a date', () => {
    expect(examPhase(null, at('2027-03-01T15:00:00Z'))).toBe('no_date');
  });

  it('uses 4 weeks by default', () => {
    expect(FINAL_STRETCH_WEEKS).toBe(4);
  });

  it.each([
    [60, 'regular'],
    [29, 'regular'],
    [28, 'final_stretch'],
    [1, 'final_stretch'],
    [0, 'exam_day'],
    [-1, 'after_exam'],
    [-400, 'after_exam'],
  ] as const)('is %s days before the exam → %s', (days, phase) => {
    expect(examPhase(EXAM, daysBefore(days))).toBe(phase);
  });

  it('moves the boundary to 14 and 15 days with 2 weeks', () => {
    expect(examPhase(EXAM, daysBefore(15), 2)).toBe('regular');
    expect(examPhase(EXAM, daysBefore(14), 2)).toBe('final_stretch');
  });

  it('turns on the first instant of the day in Brasília', () => {
    expect(examPhase(EXAM, at('2027-02-10T02:59:59Z'))).toBe('regular');
    expect(examPhase(EXAM, at('2027-02-10T03:00:00Z'))).toBe('final_stretch');
  });
});

describe('finalStretchDays — SPEC-019 CA-3', () => {
  it('runs from 28 days before the exam to the eve', () => {
    expect(finalStretchDays(EXAM)).toEqual({ first: '2027-02-10', last: '2027-03-09' });
  });

  it('runs from 14 days before with 2 weeks', () => {
    expect(finalStretchDays(EXAM, 2)).toEqual({ first: '2027-02-24', last: '2027-03-09' });
  });

  it('crosses months and years', () => {
    expect(finalStretchDays('2028-01-05')).toEqual({ first: '2027-12-08', last: '2028-01-04' });
  });
});

describe('validateExamDate — SPEC-019 CA-4', () => {
  const NOW = at('2026-12-17T12:00:00Z');
  const validate = (examDate: string | null, now = NOW, targetExamId: string | null = 'trt2') =>
    validateExamDate({ examDate, targetExamId }, now);

  it('accepts no date, with or without a target exam', () => {
    expect(validate(null)).toEqual({ ok: true, value: null });
    expect(validate(null, NOW, null)).toEqual({ ok: true, value: null });
  });

  it.each(['2026-12-17', '2027-03-10', '2031-12-17'])('accepts %s', (date) => {
    expect(validate(date)).toEqual({ ok: true, value: date });
  });

  it('refuses a date more than 5 years ahead', () => {
    expect(validate('2031-12-18')).toEqual({ ok: false, error: 'too_far' });
  });

  it('refuses a past date', () => {
    expect(validate('2026-12-16')).toEqual({ ok: false, error: 'past_date' });
  });

  it.each(['2027-02-30', '10/03/2027', '2027-3-10', '', '2027-03-10T00:00:00Z'])(
    'refuses %s as not a real date',
    (date) => {
      expect(validate(date)).toEqual({ ok: false, error: 'invalid_date' });
    },
  );

  it('refuses a date without a target exam', () => {
    expect(validate('2027-03-10', NOW, null)).toEqual({ ok: false, error: 'requires_target' });
  });

  it('decides today in Brasília, not in UTC', () => {
    const lateEvening = at('2027-03-10T02:30:00Z');
    const midnight = at('2027-03-10T03:00:00Z');

    expect(validate('2027-03-09', lateEvening)).toEqual({ ok: true, value: '2027-03-09' });
    expect(validate('2027-03-09', midnight)).toEqual({ ok: false, error: 'past_date' });
    expect(validate('2027-03-10', midnight)).toEqual({ ok: true, value: '2027-03-10' });
  });

  it('allows up to 28 February when today is 29 February', () => {
    const leapDay = at('2028-02-29T12:00:00Z');

    expect(validate('2033-02-28', leapDay)).toEqual({ ok: true, value: '2033-02-28' });
    expect(validate('2033-03-01', leapDay)).toEqual({ ok: false, error: 'too_far' });
  });
});

describe('examDateRange — bounds of the date input (SPEC-019 § 5.4)', () => {
  it('runs from today in Brasília to the same day 5 years ahead', () => {
    expect(examDateRange(at('2026-12-17T12:00:00Z'))).toEqual({
      earliest: '2026-12-17',
      latest: '2031-12-17',
    });
  });

  it('takes the day in Brasília, not in UTC', () => {
    expect(examDateRange(at('2027-03-10T02:30:00Z')).earliest).toBe('2027-03-09');
  });
});

describe('resolveExamDateOnSave — SPEC-019 CA-5', () => {
  const saved = { targetExamId: 'trt2', targetExamDate: '2027-03-10' };

  it('keeps the submitted date when the target exam is the same', () => {
    expect(
      resolveExamDateOnSave({
        saved,
        submitted: { targetExamId: 'trt2', targetExamDate: '2027-04-01' },
      }),
    ).toEqual({ targetExamDate: '2027-04-01', clearedByTargetChange: false });
    expect(
      resolveExamDateOnSave({ saved, submitted: { targetExamId: 'trt2', targetExamDate: null } }),
    ).toEqual({ targetExamDate: null, clearedByTargetChange: false });
  });

  it('clears the old date when the target exam changes and the date was not edited', () => {
    expect(
      resolveExamDateOnSave({ saved, submitted: { targetExamId: 'trt3', targetExamDate: EXAM } }),
    ).toEqual({ targetExamDate: null, clearedByTargetChange: true });
  });

  it('keeps a new date typed with the new target exam, without a notice', () => {
    expect(
      resolveExamDateOnSave({
        saved,
        submitted: { targetExamId: 'trt3', targetExamDate: '2027-05-20' },
      }),
    ).toEqual({ targetExamDate: '2027-05-20', clearedByTargetChange: false });
  });

  it('does not report a clearing when the target changes and there was no date', () => {
    expect(
      resolveExamDateOnSave({
        saved: { targetExamId: 'trt2', targetExamDate: null },
        submitted: { targetExamId: 'trt3', targetExamDate: null },
      }),
    ).toEqual({ targetExamDate: null, clearedByTargetChange: false });
  });

  it('clears the date when the target becomes none, with a notice only if there was a date', () => {
    expect(
      resolveExamDateOnSave({ saved, submitted: { targetExamId: null, targetExamDate: EXAM } }),
    ).toEqual({ targetExamDate: null, clearedByTargetChange: true });
    expect(
      resolveExamDateOnSave({
        saved: { targetExamId: 'trt2', targetExamDate: null },
        submitted: { targetExamId: null, targetExamDate: null },
      }),
    ).toEqual({ targetExamDate: null, clearedByTargetChange: false });
  });
});
