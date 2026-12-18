import type { DbClient } from '@/shared/supabase';
import { readStudyTarget } from '../data/settings-repository';
import { daysUntilExam, examPhase, type ExamPhase } from '../domain';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

export type ExamDateNoticeData = {
  phase: Exclude<ExamPhase, 'no_date' | 'regular'>;
  /** 'YYYY-MM-DD'. */
  examDate: string;
  daysLeft: number;
};

/** null when no notice is due or the date cannot be read: the pages never depend on it (CA-25). */
export async function getExamDateNotice(
  client: DbClient,
  userId: string,
  now: Date,
): Promise<ExamDateNoticeData | null> {
  const target = await readStudyTarget(client, userId);
  if (!target.ok) {
    console.error('getExamDateNotice: exam date not read');
    return null;
  }
  const { targetExamDate } = target.value;
  const phase = examPhase(targetExamDate, now);
  if (targetExamDate === null || phase === 'no_date' || phase === 'regular') return null;
  return { phase, examDate: targetExamDate, daysLeft: daysUntilExam(targetExamDate, now) };
}
