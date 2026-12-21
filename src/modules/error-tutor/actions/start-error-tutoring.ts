'use server';

import { redirect } from 'next/navigation';
import { createAIProvider, readAIMode } from '@/modules/ai';
import { readPackQuestions } from '../data/tutoring-repository';
import {
  ERROR_TUTOR_SKILL,
  ERROR_TUTOR_SKILL_VERSION,
  SELECTION_ERROR_MESSAGES,
  buildErrorTutoringInput,
  validateTutoringSelection,
} from '../domain';
import { tutorAvailability } from './get-tutor-availability';
import { TUTORING_FIELDS, TUTORING_MESSAGES, type TutoringFormState } from './form-state';
import { loadCandidates } from './load-candidates';
import { toPackedQuestions } from './pack';
import { tutoringHref } from './routes';
import { formTexts, requireUser } from './session';

/**
 * "Gerar pacote" (CA-12): validates the chosen questions against the candidates read now, builds
 * the pack in the chosen order, stores the manual request and opens its page.
 */
export async function startErrorTutoring(
  _previous: TutoringFormState,
  formData: FormData,
): Promise<TutoringFormState> {
  const selected = formTexts(formData, TUTORING_FIELDS.question);
  const failure = (message: string): TutoringFormState => ({ status: 'error', message, selected });

  const { client, userId } = await requireUser();
  const mode = await readAIMode(client, userId);
  if (!mode.ok) return failure(TUTORING_MESSAGES.startFailed);
  const availability = tutorAvailability(mode.value);
  if (!availability.available) return failure(availability.message);

  const read = await loadCandidates(client, userId, new Date());
  if (!read.ok) return failure(TUTORING_MESSAGES.startFailed);
  const chosen = validateTutoringSelection(selected, read.value.candidates);
  if (!chosen.ok) return failure(SELECTION_ERROR_MESSAGES[chosen.error]);

  const questionIds = chosen.value.map((candidate) => candidate.questionId);
  const questions = await readPackQuestions(client, questionIds);
  if (!questions.ok) return failure(TUTORING_MESSAGES.startFailed);
  const factsById = new Map(questions.value.map((facts) => [facts.id, facts]));
  const entries = [];
  for (const candidate of chosen.value) {
    const facts = factsById.get(candidate.questionId);
    if (facts === undefined) return failure(SELECTION_ERROR_MESSAGES.unavailable);
    const answer = read.value.answersById.get(candidate.answerId)?.answer ?? null;
    entries.push({ facts, outcome: candidate.outcome, answer });
  }

  const started = await createAIProvider(client, mode.value).start({
    type: 'error_tutoring',
    prompt: buildErrorTutoringInput(toPackedQuestions(entries), ERROR_TUTOR_SKILL_VERSION),
    reference: {
      skill: ERROR_TUTOR_SKILL,
      skill_version: ERROR_TUTOR_SKILL_VERSION,
      question_ids: questionIds,
      answer_ids: chosen.value.map((candidate) => candidate.answerId),
    },
  });
  if (!started.ok) return failure(TUTORING_MESSAGES.startFailed);
  redirect(tutoringHref(started.requestId));
}
