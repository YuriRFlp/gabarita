import type { PracticeFeedback } from '@/modules/questions';
import type { DbClient } from '@/shared/supabase';
import { tutoringOutcome } from '../domain';
import { getTutorAvailability } from './get-tutor-availability';
import { tutorHref } from './routes';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

export type CorrectionAnswer = Pick<
  PracticeFeedback,
  'id' | 'result' | 'confidence' | 'annulled' | 'outdated' | 'preliminaryKey'
>;

/** The "Explicar com o tutor" link of the correction, when the answer qualifies (CA-13, CA-22). */
export async function getCorrectionTutorHref(
  client: DbClient,
  userId: string,
  feedback: CorrectionAnswer,
): Promise<string | undefined> {
  const outcome = tutoringOutcome({
    correct: feedback.result === 'blank' ? null : feedback.result === 'correct',
    confidence: feedback.confidence,
    question: feedback,
  });
  if (outcome === null) return undefined;
  const tutor = await getTutorAvailability(client, userId);
  return tutor.ok && tutor.value.available ? tutorHref(feedback.id) : undefined;
}
