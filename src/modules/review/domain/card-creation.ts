import type { AnswerKeyStatus, ConfidenceLevel, ContentSource } from '@/modules/questions/domain';

/** One row of v_question_card_candidates, or the facts of a single fresh answer. */
export type QuestionCardFacts = {
  questionId: string;
  source: ContentSource;
  annulled: boolean;
  outdated: boolean;
  /** null when the question has no paper. */
  answerKeyStatus: AnswerKeyStatus | null;
  hasCard: boolean;
  lastAnsweredAt: Date;
  wrongCount: number;
  blankCount: number;
  correctGuessCount: number;
  correctDoubtCount: number;
  correctCertainCount: number;
};

export type CardDecisionReason =
  'no_trigger' | 'annulled' | 'outdated' | 'preliminary_key' | 'card_exists';

export type CardDecision = { create: true } | { create: false; reason: CardDecisionReason };

export type NewQuestionCard = { questionId: string; source: ContentSource };

export type AnsweredQuestion = {
  id: string;
  source: ContentSource;
  annulled: boolean;
  outdated: boolean;
  answerKeyStatus: AnswerKeyStatus | null;
};

export type CardAnswer = {
  /** null = left blank. */
  correct: boolean | null;
  confidence: ConfidenceLevel | null;
  answeredAt: Date;
};

/** The facts of one fresh answer; an existing card is left to the unique constraint. */
export function answerCardFacts(question: AnsweredQuestion, answer: CardAnswer): QuestionCardFacts {
  const count = (matches: boolean) => (matches ? 1 : 0);
  const hit = (confidence: ConfidenceLevel) =>
    count(answer.correct === true && answer.confidence === confidence);
  return {
    questionId: question.id,
    source: question.source,
    annulled: question.annulled,
    outdated: question.outdated,
    answerKeyStatus: question.answerKeyStatus,
    hasCard: false,
    lastAnsweredAt: answer.answeredAt,
    wrongCount: count(answer.correct === false),
    blankCount: count(answer.correct === null),
    correctGuessCount: hit('guess'),
    correctDoubtCount: hit('doubt'),
    correctCertainCount: hit('certain'),
  };
}

/** A blank answer counts as not knowing, like a wrong one (SPEC-023 Q4). */
function hasTrigger(facts: QuestionCardFacts): boolean {
  return (
    facts.wrongCount + facts.blankCount + facts.correctGuessCount + facts.correctDoubtCount > 0
  );
}

/**
 * docs/04 § Criação automática de cartões. The trigger is checked first so that a firm correct
 * answer never produces a card notice, whatever the state of the question (SPEC-023 CA-8).
 */
export function decideQuestionCard(facts: QuestionCardFacts): CardDecision {
  if (!hasTrigger(facts)) return { create: false, reason: 'no_trigger' };
  if (facts.annulled) return { create: false, reason: 'annulled' };
  if (facts.outdated) return { create: false, reason: 'outdated' };
  if (facts.answerKeyStatus === 'preliminary') return { create: false, reason: 'preliminary_key' };
  if (facts.hasCard) return { create: false, reason: 'card_exists' };
  return { create: true };
}

function compareIds(a: string, b: string): number {
  return Number(a > b) - Number(a < b);
}

/** Stable order: lastAnsweredAt ascending, then questionId, so new cards follow the mistakes. */
export function planPendingCards(
  candidates: ReadonlyArray<QuestionCardFacts>,
): ReadonlyArray<NewQuestionCard> {
  return candidates
    .filter((facts) => decideQuestionCard(facts).create)
    .sort(
      (a, b) =>
        a.lastAnsweredAt.getTime() - b.lastAnsweredAt.getTime() ||
        compareIds(a.questionId, b.questionId),
    )
    .map((facts) => ({ questionId: facts.questionId, source: facts.source }));
}
