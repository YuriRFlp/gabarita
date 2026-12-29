import { EXAM_STATUSES, type ExamStatus } from './catalog-types.ts';

/** Position of the status in the life of an exam, from 0 (expected) to 5 (result published). */
export function examStatusOrder(status: ExamStatus): number {
  return EXAM_STATUSES.indexOf(status);
}

export function isNoticePublished(status: ExamStatus): boolean {
  return examStatusOrder(status) >= examStatusOrder('notice_published');
}

/**
 * An exam that is over leaves the priority (ADR-015). `today` is the user's local date as
 * YYYY-MM-DD; on the day of the exam itself it is not over yet.
 */
export function isExamOver(
  position: { examDate: string | null },
  exam: { status: ExamStatus },
  today: string,
): boolean {
  if (examStatusOrder(exam.status) >= examStatusOrder('exam_taken')) return true;
  return position.examDate !== null && position.examDate < today;
}
