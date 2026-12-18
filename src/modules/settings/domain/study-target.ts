export type StudyTarget = {
  targetExamId: string | null;
  targetNoticePublished: boolean;
  /** 'YYYY-MM-DD' in America/Sao_Paulo; requires a target exam (SPEC-019). */
  targetExamDate: string | null;
};

type NoticeFields = Pick<StudyTarget, 'targetExamId' | 'targetNoticePublished'>;

/** docs/04 exception 1 refers to the target exam's notice, so the flag needs a target. */
export function validateStudyTarget<T extends NoticeFields>(
  input: T,
): { ok: true; value: T } | { ok: false; error: 'notice_requires_target' } {
  if (input.targetNoticePublished && input.targetExamId === null) {
    return { ok: false, error: 'notice_requires_target' };
  }
  return { ok: true, value: input };
}
