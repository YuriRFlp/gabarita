'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { discardAIRequest, readAIMode } from '@/modules/ai';
import { tutorAvailability } from './get-tutor-availability';
import { TUTORING_FIELDS, TUTORING_MESSAGES, type TutoringFormState } from './form-state';
import { TUTOR_ROUTE, tutoringHref } from './routes';
import { formText, requireUser } from './session';
import { readTutoringRequest } from './tutoring-request';

function failure(message: string): TutoringFormState {
  return { status: 'error', message };
}

/** "Descartar" (CA-18): closes an open request; its questions become candidates again. */
export async function discardErrorTutoring(
  _previous: TutoringFormState,
  formData: FormData,
): Promise<TutoringFormState> {
  const requestId = formText(formData, TUTORING_FIELDS.requestId);

  const { client, userId } = await requireUser();
  const mode = await readAIMode(client, userId);
  if (!mode.ok) return failure(TUTORING_MESSAGES.discardFailed);
  const availability = tutorAvailability(mode.value);
  if (!availability.available) return failure(availability.message);

  const read = await readTutoringRequest(client, requestId);
  if (!read.ok) {
    return failure(
      read.error === 'not_found' ? TUTORING_MESSAGES.notFound : TUTORING_MESSAGES.discardFailed,
    );
  }
  if (read.request.status !== 'awaiting_response') return failure(TUTORING_MESSAGES.closed);

  const discarded = await discardAIRequest(client, read.request.id);
  if (!discarded.ok) {
    return failure(
      discarded.error === 'not_open' ? TUTORING_MESSAGES.closed : TUTORING_MESSAGES.discardFailed,
    );
  }
  revalidatePath(TUTOR_ROUTE);
  redirect(tutoringHref(read.request.id));
}
