'use server';

import { revalidatePath } from 'next/cache';
import { readAIMode } from '@/modules/ai';
import { REVIEW_ROUTE } from '@/modules/review';
import {
  importErrorTutoring,
  readSubtopicIndex,
  readTutoredQuestionIds,
} from '../data/tutoring-repository';
import {
  toConceptCardDrafts,
  validateErrorTutoring,
  type TutoringIssue,
  type ValidatedTutoring,
} from '../domain';
import { parseErrorTutoring } from './error-tutoring-schema';
import { tutorAvailability } from './get-tutor-availability';
import { TUTORING_FIELDS, TUTORING_MESSAGES, type TutoringFormState } from './form-state';
import { loadPack } from './pack';
import { TUTOR_ROUTE, tutoringHref } from './routes';
import { formText, formTexts, requireUser } from './session';
import { readTutoringRequest } from './tutoring-request';

function failure(message: string, issues?: ReadonlyArray<TutoringIssue>): TutoringFormState {
  return { status: 'error', message, ...(issues ? { issues } : {}) };
}

function topicIdsOf(validated: ValidatedTutoring): string[] {
  return [...new Set(validated.items.flatMap((item) => item.cards.map((card) => card.topicId)))];
}

/**
 * "Importar" (CA-15, CA-16): trusts nothing from the preview. Reads raw_response again, validates it
 * against the pack, refuses a question tutored by another import since, and writes only the checked
 * cards with the request's closing in one transaction.
 */
export async function confirmErrorTutoring(
  _previous: TutoringFormState,
  formData: FormData,
): Promise<TutoringFormState> {
  const requestId = formText(formData, TUTORING_FIELDS.requestId);
  const checked = new Set(formTexts(formData, TUTORING_FIELDS.card));

  const { client, userId } = await requireUser();
  const mode = await readAIMode(client, userId);
  if (!mode.ok) return failure(TUTORING_MESSAGES.importFailed);
  const availability = tutorAvailability(mode.value);
  if (!availability.available) return failure(availability.message);

  const read = await readTutoringRequest(client, requestId);
  if (!read.ok) {
    return failure(
      read.error === 'not_found' ? TUTORING_MESSAGES.notFound : TUTORING_MESSAGES.importFailed,
    );
  }
  const { request, reference } = read;
  if (request.status !== 'awaiting_response') return failure(TUTORING_MESSAGES.closed);
  if (request.rawResponse === null) return failure(TUTORING_MESSAGES.notChecked);

  const parsed = parseErrorTutoring(request.rawResponse);
  if (!parsed.ok) return failure(TUTORING_MESSAGES.checkIssues, parsed.issues);
  const pack = await loadPack(client, userId, reference);
  if (!pack.ok) return failure(TUTORING_MESSAGES.importFailed);
  const validated = validateErrorTutoring(parsed.value, pack.value);
  if (!validated.ok) return failure(TUTORING_MESSAGES.checkIssues, validated.issues);

  const tutored = await readTutoredQuestionIds(client, userId);
  if (!tutored.ok) return failure(TUTORING_MESSAGES.importFailed);
  // A concurrent import of this same request is not "another tutoring": the write answers GB001.
  const overlap = pack.value.find(
    (question) => (tutored.value.get(question.id)?.requestId ?? request.id) !== request.id,
  );
  if (overlap !== undefined) return failure(TUTORING_MESSAGES.alreadyExplained(overlap.order));

  const index = await readSubtopicIndex(client, topicIdsOf(validated.value));
  if (!index.ok) return failure(TUTORING_MESSAGES.importFailed);
  let drafts;
  try {
    drafts = toConceptCardDrafts(validated.value, index.value, checked);
  } catch (error) {
    console.error('confirmErrorTutoring: subtopic missing from the index', error);
    return failure(TUTORING_MESSAGES.importFailed);
  }

  const imported = await importErrorTutoring(client, request.id, drafts);
  if (!imported.ok) {
    return failure(
      imported.error === 'not_open' ? TUTORING_MESSAGES.closed : TUTORING_MESSAGES.importFailed,
    );
  }
  revalidatePath(REVIEW_ROUTE);
  revalidatePath(TUTOR_ROUTE);
  revalidatePath(tutoringHref(request.id));
  return { status: 'imported', created: imported.created };
}
