const DAY_MS = 86_400_000;

/** `ageDays` is null when the exam has no verification date. */
export type StaleExam = { examId: string; ageDays: number | null };

/**
 * Exams verified more than `maxAgeDays` ago, oldest first; the ones never verified come before all.
 * `today` and `verifiedAt` are calendar days (YYYY-MM-DD).
 */
export function staleExams(
  exams: ReadonlyArray<{ id: string; verifiedAt: string | null }>,
  today: string,
  maxAgeDays: number,
): StaleExam[] {
  const order = (exam: StaleExam) => exam.ageDays ?? Infinity;
  return exams
    .map(({ id, verifiedAt }) => ({
      examId: id,
      ageDays: verifiedAt === null ? null : (Date.parse(today) - Date.parse(verifiedAt)) / DAY_MS,
    }))
    .filter((exam) => order(exam) > maxAgeDays)
    .sort((a, b) =>
      order(a) === order(b) ? a.examId.localeCompare(b.examId) : order(a) > order(b) ? -1 : 1,
    );
}
