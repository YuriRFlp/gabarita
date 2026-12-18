import type { DbClient } from '../../src/shared/supabase/types.ts';

/**
 * Target exam and exam date as stored, bypassing the form's checks (e.g. a date already past).
 * Kept out of users.ts, which imports vitest, so the E2E data helpers can share it.
 */
export async function setTargetExamDate(
  admin: DbClient,
  userId: string,
  examDate: string | null,
  examId: string | null = examDate === null ? null : 'trt2',
): Promise<void> {
  const { error } = await admin
    .from('settings')
    .upsert(
      { user_id: userId, target_exam_id: examId, target_exam_date: examDate },
      { onConflict: 'user_id' },
    );
  if (error) throw error;
}
