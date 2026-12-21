import type { DbClient } from '@/shared/supabase';
import {
  readTutoredQuestionIds,
  readTutoringAnswers,
  type LoadResult,
  type TutoredQuestion,
  type TutoringAnswerRow,
} from '../data/tutoring-repository';
import { TUTORING_WINDOW_DAYS, selectTutoringCandidates, type TutoringCandidate } from '../domain';

const DAY_MS = 86_400_000;

export type CandidatesRead = {
  candidates: ReadonlyArray<TutoringCandidate>;
  answersById: ReadonlyMap<string, TutoringAnswerRow>;
  tutored: ReadonlyMap<string, TutoredQuestion>;
};

/**
 * The user's tutoring candidates at `now` (CA-8, CA-10). The read reaches one day past the window,
 * so the domain alone decides the Brasília calendar edges.
 */
export async function loadCandidates(
  client: DbClient,
  userId: string,
  now: Date,
): Promise<LoadResult<CandidatesRead>> {
  const since = new Date(now.getTime() - (TUTORING_WINDOW_DAYS + 1) * DAY_MS);
  const [answers, tutored] = await Promise.all([
    readTutoringAnswers(client, userId, { since }),
    readTutoredQuestionIds(client, userId),
  ]);
  if (!answers.ok) return answers;
  if (!tutored.ok) return tutored;
  return {
    ok: true,
    value: {
      candidates: selectTutoringCandidates(answers.value, new Set(tutored.value.keys()), now),
      answersById: new Map(answers.value.map((answer) => [answer.answerId, answer])),
      tutored: tutored.value,
    },
  };
}
