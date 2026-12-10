'use server';

import { redirect } from 'next/navigation';
import { createAIProvider, readAIMode } from '@/modules/ai';
import { readReferenceCatalog } from '../data/reference-catalog';
import { buildPaperExtractionPrompt } from '../domain';
import { START_FAILED_MESSAGE, formError, startFailure, type FormState } from './form-state';
import { importRequestRoute } from './routes';
import { requireUser } from './session';

/** "Gerar prompt de extração" (CA-13, CA-14): stores the request and opens its page. */
export async function startPaperImport(): Promise<FormState> {
  const { client, userId } = await requireUser();
  const [mode, catalog] = await Promise.all([
    readAIMode(client, userId),
    readReferenceCatalog(client),
  ]);
  if (!mode.ok || !catalog.ok) return formError(START_FAILED_MESSAGE);

  const started = await createAIProvider(client, mode.value).start({
    type: 'paper_extraction',
    prompt: buildPaperExtractionPrompt(catalog.value),
    reference: {},
  });
  if (!started.ok) return startFailure(started);
  redirect(importRequestRoute(started.requestId));
}
