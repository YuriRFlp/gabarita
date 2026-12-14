import type { DbClient } from '@/shared/supabase';
import { insertQuestionCards } from '../data/review-repository';
import {
  answerCardFacts,
  decideQuestionCard,
  type AnsweredQuestion,
  type CardAnswer,
} from '../domain';

// Server-side helper, deliberately without 'use server': not callable from the client.

/**
 * Creates the card of a fresh answer when the rule asks for one (docs/04). Never fails the caller:
 * the answer stays stored and syncPendingCards creates the card later.
 */
export async function createCardForAnswer(
  client: DbClient,
  userId: string,
  input: { question: AnsweredQuestion; answer: CardAnswer },
): Promise<void> {
  const facts = answerCardFacts(input.question, input.answer);
  if (!decideQuestionCard(facts).create) return;
  await insertQuestionCards(
    client,
    userId,
    [{ questionId: facts.questionId, source: facts.source }],
    input.answer.answeredAt,
  );
}
