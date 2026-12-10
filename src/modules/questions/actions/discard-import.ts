'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { discardAIRequest } from '@/modules/ai';
import { REQUEST_NOT_FOUND_MESSAGE, formError, type FormState } from './form-state';
import { importRequestRoute } from './routes';
import { formText, requireUser } from './session';

const DISCARD_FAILED_MESSAGE = 'Não foi possível descartar a solicitação. Tente de novo.';

/** "Descartar" (CA-22): the request page then refuses pasting and importing. */
export async function discardImport(_previous: FormState, formData: FormData): Promise<FormState> {
  const requestId = z.uuid().safeParse(formText(formData, 'requestId'));
  if (!requestId.success) return formError(REQUEST_NOT_FOUND_MESSAGE);

  const { client } = await requireUser();
  const discarded = await discardAIRequest(client, requestId.data);
  // Already closed (or not the user's) needs no error: the page shows the request as concluded.
  if (!discarded.ok && discarded.error === 'write_failed') return formError(DISCARD_FAILED_MESSAGE);

  revalidatePath(importRequestRoute(requestId.data));
  redirect(importRequestRoute(requestId.data));
}
