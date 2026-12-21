import { z } from 'zod';
import type { AIRequestReference } from '@/modules/ai';
import type { DbClient } from '@/shared/supabase';
import {
  readPackQuestions,
  readTutoringAnswers,
  type LoadResult,
  type PackQuestionFacts,
  type TutoringAnswerRow,
} from '../data/tutoring-repository';
import {
  ERROR_TUTOR_SKILL,
  MAX_TUTORING_QUESTIONS,
  tutoringOutcome,
  type PackedQuestion,
  type TutoringOutcome,
} from '../domain';

const LOAD_FAILED = { ok: false, error: 'load_failed' } as const;

const referenceSchema = z
  .object({
    skill: z.literal(ERROR_TUTOR_SKILL),
    question_ids: z.array(z.uuid()).min(1).max(MAX_TUTORING_QUESTIONS),
    answer_ids: z.array(z.uuid()),
  })
  .refine((value) => value.question_ids.length === value.answer_ids.length);

/** The pack of a request, as startErrorTutoring stored it in ai_requests.reference (CA-12). */
export type TutoringReference = {
  questionIds: ReadonlyArray<string>;
  answerIds: ReadonlyArray<string>;
};

export function parseTutoringReference(reference: AIRequestReference): TutoringReference | null {
  const parsed = referenceSchema.safeParse(reference);
  if (!parsed.success) return null;
  return { questionIds: parsed.data.question_ids, answerIds: parsed.data.answer_ids };
}

/** Attaches the pack order (1-based, as chosen) and the user's answer to each question. */
export function toPackedQuestions(
  entries: ReadonlyArray<{
    facts: PackQuestionFacts;
    outcome: TutoringOutcome;
    answer: string | null;
  }>,
): PackedQuestion[] {
  return entries.map(({ facts, outcome, answer }, position) => ({
    ...facts,
    order: position + 1,
    outcome,
    answer,
  }));
}

/**
 * The outcome the answer had when it was packed. The question may have become outdated or annulled
 * since; the pack keeps describing the answer, so those flags are not looked at here.
 */
function packedOutcome(answer: TutoringAnswerRow): TutoringOutcome {
  const asAnswered = tutoringOutcome({
    correct: answer.correct,
    confidence: answer.confidence,
    question: { annulled: false, outdated: false, preliminaryKey: false },
  });
  // Answers are never edited, so a packed answer still qualifies; 'wrong' only covers a row edited by hand.
  return asAnswered ?? 'wrong';
}

/** Rebuilds the pack of a stored request, to validate the pasted response against it. */
export async function loadPack(
  client: DbClient,
  userId: string,
  reference: TutoringReference,
): Promise<LoadResult<PackedQuestion[]>> {
  const [questions, answers] = await Promise.all([
    readPackQuestions(client, reference.questionIds),
    readTutoringAnswers(client, userId, { answerIds: reference.answerIds }),
  ]);
  if (!questions.ok) return questions;
  if (!answers.ok) return answers;
  const factsById = new Map(questions.value.map((facts) => [facts.id, facts]));
  const answersById = new Map(answers.value.map((answer) => [answer.answerId, answer]));
  const entries = [];
  for (const [position, questionId] of reference.questionIds.entries()) {
    const facts = factsById.get(questionId);
    const answer = answersById.get(reference.answerIds[position] ?? '');
    if (facts === undefined || answer === undefined || answer.questionId !== questionId) {
      console.error('loadPack: question or answer of the pack not found', questionId);
      return LOAD_FAILED;
    }
    entries.push({ facts, outcome: packedOutcome(answer), answer: answer.answer });
  }
  return { ok: true, value: toPackedQuestions(entries) };
}
