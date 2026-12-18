import { addDays, calendarDate } from '@/modules/questions/domain';

/** Length of the final stretch, shared by the review, the cycle and the notices (SPEC-019 Q9). */
export const FINAL_STRETCH_WEEKS = 4;
export const MAX_EXAM_DATE_YEARS_AHEAD = 5;

export type ExamPhase = 'no_date' | 'regular' | 'final_stretch' | 'exam_day' | 'after_exam';
export type ExamDateError = 'invalid_date' | 'past_date' | 'too_far' | 'requires_target';

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

/** Whole calendar days from the first YYYY-MM-DD day to the second; negative when it is earlier. */
export function calendarDaysBetween(from: string, to: string): number {
  return Math.round(dayNumber(to) - dayNumber(from));
}

function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

/** Calendar days in America/Sao_Paulo; examDate is 'YYYY-MM-DD'. */
export function daysUntilExam(examDate: string, now: Date): number {
  return calendarDaysBetween(calendarDate(now), examDate);
}

export function examPhase(
  examDate: string | null,
  now: Date,
  finalStretchWeeks: number = FINAL_STRETCH_WEEKS,
): ExamPhase {
  if (examDate === null) return 'no_date';
  const days = daysUntilExam(examDate, now);
  if (days < 0) return 'after_exam';
  if (days === 0) return 'exam_day';
  return days <= finalStretchWeeks * 7 ? 'final_stretch' : 'regular';
}

/** First and last calendar day of the final stretch: examDate − 7 × weeks up to the eve. */
export function finalStretchDays(
  examDate: string,
  finalStretchWeeks: number = FINAL_STRETCH_WEEKS,
): { first: string; last: string } {
  return { first: addDays(examDate, -7 * finalStretchWeeks), last: addDays(examDate, -1) };
}

/**
 * Days a new exam date may take: today in America/Sao_Paulo up to the same day
 * MAX_EXAM_DATE_YEARS_AHEAD years ahead. On 29 Feb the bound '…-02-29' still sorts between 28 Feb
 * and 1 Mar, so a date compares correctly against it even in a common year.
 */
export function examDateRange(now: Date): { earliest: string; latest: string } {
  const today = calendarDate(now);
  return {
    earliest: today,
    latest: `${Number(today.slice(0, 4)) + MAX_EXAM_DATE_YEARS_AHEAD}${today.slice(4)}`,
  };
}

export function validateExamDate(
  input: { examDate: string | null; targetExamId: string | null },
  now: Date,
): { ok: true; value: string | null } | { ok: false; error: ExamDateError } {
  const { examDate } = input;
  if (examDate === null) return { ok: true, value: null };
  if (!isRealDate(examDate)) return { ok: false, error: 'invalid_date' };
  if (input.targetExamId === null) return { ok: false, error: 'requires_target' };

  const { earliest, latest } = examDateRange(now);
  if (examDate < earliest) return { ok: false, error: 'past_date' };
  if (examDate > latest) return { ok: false, error: 'too_far' };
  return { ok: true, value: examDate };
}

/**
 * A new target exam drops the date of the old one, unless a different date was sent with it, which
 * the user must have typed (SPEC-019 Q11). Without JavaScript the old date comes back untouched.
 */
export function resolveExamDateOnSave(input: {
  saved: { targetExamId: string | null; targetExamDate: string | null };
  submitted: { targetExamId: string | null; targetExamDate: string | null };
}): { targetExamDate: string | null; clearedByTargetChange: boolean } {
  const { saved, submitted } = input;
  if (saved.targetExamId === submitted.targetExamId) {
    return { targetExamDate: submitted.targetExamDate, clearedByTargetChange: false };
  }
  const keepsSubmitted =
    submitted.targetExamId !== null && submitted.targetExamDate !== saved.targetExamDate;
  if (keepsSubmitted) {
    return { targetExamDate: submitted.targetExamDate, clearedByTargetChange: false };
  }
  return { targetExamDate: null, clearedByTargetChange: saved.targetExamDate !== null };
}
