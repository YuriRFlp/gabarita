'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { readAIMode, saveManualResponse } from '@/modules/ai';
import { validateErrorTutoring, type TutoringIssue } from '../domain';
import { parseErrorTutoring } from './error-tutoring-schema';
import { tutorAvailability } from './get-tutor-availability';
import { TUTORING_FIELDS, TUTORING_MESSAGES, type TutoringFormState } from './form-state';
import { loadPack } from './pack';
import { tutoringHref } from './routes';
import { formText, requireUser } from './session';
import { readTutoringRequest } from './tutoring-request';

/**
 * "Conferir" (CA-14): stores the pasted text as the request's raw_response, replacing an earlier
 * one, and validates it against the pack. Valid: the page is opened again and shows the preview,
 * read back from raw_response. Invalid: every issue comes back with the text kept.
 */
export async function submitErrorTutoring(
  _previous: TutoringFormState,
  formData: FormData,
): Promise<TutoringFormState> {
  const requestId = formText(formData, TUTORING_FIELDS.requestId);
  const pasted = formText(formData, TUTORING_FIELDS.response) ?? '';
  const failure = (message: string, issues?: ReadonlyArray<TutoringIssue>): TutoringFormState => ({
    status: 'error',
    message,
    pasted,
    ...(issues ? { issues } : {}),
  });

  const { client, userId } = await requireUser();
  const mode = await readAIMode(client, userId);
  if (!mode.ok) return failure(TUTORING_MESSAGES.checkFailed);
  const availability = tutorAvailability(mode.value);
  if (!availability.available) return failure(availability.message);

  const read = await readTutoringRequest(client, requestId);
  if (!read.ok) {
    return failure(
      read.error === 'not_found' ? TUTORING_MESSAGES.notFound : TUTORING_MESSAGES.checkFailed,
    );
  }
  const { request, reference } = read;
  if (request.status !== 'awaiting_response') return failure(TUTORING_MESSAGES.closed);

  const parsed = parseErrorTutoring(pasted);
  // An empty paste must not wipe a response checked before.
  if (pasted.trim() === '' && !parsed.ok)
    return failure(TUTORING_MESSAGES.checkIssues, parsed.issues);

  const saved = await saveManualResponse(client, request.id, pasted);
  if (!saved.ok) {
    return failure(
      saved.error === 'not_open' ? TUTORING_MESSAGES.closed : TUTORING_MESSAGES.checkFailed,
    );
  }
  revalidatePath(tutoringHref(request.id));
  if (!parsed.ok) return failure(TUTORING_MESSAGES.checkIssues, parsed.issues);

  const pack = await loadPack(client, userId, reference);
  if (!pack.ok) return failure(TUTORING_MESSAGES.checkFailed);
  const validated = validateErrorTutoring(parsed.value, pack.value);
  if (!validated.ok) return failure(TUTORING_MESSAGES.checkIssues, validated.issues);

  redirect(tutoringHref(request.id));
}
