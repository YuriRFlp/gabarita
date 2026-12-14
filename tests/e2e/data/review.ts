import { randomUUID } from 'node:crypto';
import { createCard, createPaper, deletePaper } from '#factories/cards';
import { adminClient } from '../support/users.ts';

// Fictitious content only (ADR-025).

const DAY_MS = 86_400_000;

export const LAST_ANSWER_AT = '2026-12-12T15:00:00Z';

type QuestionCardSeed = {
  statement: string;
  /** Older due dates come first in the queue. */
  dueDaysAgo?: number;
  trueFalse?: boolean;
  baseText?: string;
  commentary?: string;
};

export type SeededCard = { cardId: string; questionId: string };

/** The cards of one test, with their questions on a paper of its own. */
export async function createDeck(userId: string) {
  const admin = adminClient();
  const paperId = await createPaper(admin, 'final');
  const questionIds: string[] = [];

  return {
    async addQuestionCard(seed: QuestionCardSeed): Promise<SeededCard> {
      const questionId = randomUUID();
      const inserted = await admin.from('questions').insert({
        id: questionId,
        paper_id: paperId,
        number: questionIds.length + 1,
        exam_board_id: 'fumarc',
        format: seed.trueFalse ? 'true_false' : 'multiple_choice',
        base_text: seed.baseText ?? null,
        statement: seed.statement,
        options: seed.trueFalse
          ? null
          : ['A', 'B', 'C', 'D', 'E'].map((letter) => ({
              letter,
              text: `Alternativa fictícia ${letter}`,
            })),
        answer_key: seed.trueFalse ? 'C' : 'B',
        commentary_md: seed.commentary ?? null,
        commentary_source: seed.commentary ? 'ai_manual' : null,
        source: 'past_paper',
      });
      if (inserted.error) throw inserted.error;
      questionIds.push(questionId);
      const due = new Date(Date.now() - (seed.dueDaysAgo ?? 1) * DAY_MS).toISOString();
      const cardId = await createCard(admin, userId, { question_id: questionId, due });
      return { cardId, questionId };
    },

    addConceptCard(front: string, back: string): Promise<string> {
      return createCard(admin, userId, { front, back });
    },

    /** A wrong answer marked as doubt, on a fixed day. */
    async addWrongAnswer(questionId: string): Promise<void> {
      const { error } = await admin.from('answers').insert({
        user_id: userId,
        question_id: questionId,
        answer: 'D',
        correct: false,
        confidence: 'doubt',
        answered_at: LAST_ANSWER_AT,
      });
      if (error) throw error;
    },

    async cleanup(): Promise<void> {
      if (questionIds.length > 0) {
        const { error } = await admin.from('questions').delete().in('id', questionIds);
        if (error) throw error;
      }
      await deletePaper(admin, paperId);
    },
  };
}

export type Deck = Awaited<ReturnType<typeof createDeck>>;
