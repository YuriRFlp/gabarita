import type { DbClient } from '@/shared/supabase';
import { readQuestionCardCreatedAt } from '../data/review-repository';
import {
  answerCardFacts,
  decideQuestionCard,
  type AnsweredQuestion,
  type CardAnswer,
} from '../domain';

// Server-side reader, deliberately without 'use server': not callable from the client.

export type QuestionCardStatus = 'created' | 'existing' | 'awaiting_final_key';

/**
 * The card notice of a correction (SPEC-023 CA-5, CA-8). null = no notice: the answer asks for no
 * card, or the card could not be read or created yet.
 */
export async function getQuestionCardStatus(
  client: DbClient,
  userId: string,
  input: { question: AnsweredQuestion; answer: CardAnswer },
): Promise<QuestionCardStatus | null> {
  const decision = decideQuestionCard(answerCardFacts(input.question, input.answer));
  if (!decision.create && decision.reason !== 'preliminary_key') return null;
  const card = await readQuestionCardCreatedAt(client, userId, input.question.id);
  if (!card.ok) return null;
  if (card.value !== null) {
    return card.value >= input.answer.answeredAt ? 'created' : 'existing';
  }
  return decision.create ? null : 'awaiting_final_key';
}
