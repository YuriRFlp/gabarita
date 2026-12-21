import { z } from 'zod';
import { readAIRequest, type AIRequest } from '@/modules/ai';
import type { DbClient } from '@/shared/supabase';
import { parseTutoringReference, type TutoringReference } from './pack';

export type TutoringRequestRead =
  | { ok: true; request: AIRequest; reference: TutoringReference }
  | { ok: false; error: 'not_found' | 'load_failed' };

const requestIdSchema = z.uuid();

/**
 * The user's error tutoring request of `requestId`. Another user's request (RLS), another type, or
 * an id that is not a uuid are all not_found, so the page answers 404 alike.
 */
export async function readTutoringRequest(
  client: DbClient,
  requestId: string | undefined,
): Promise<TutoringRequestRead> {
  if (!requestIdSchema.safeParse(requestId).success || requestId === undefined) {
    return { ok: false, error: 'not_found' };
  }
  const read = await readAIRequest(client, requestId);
  if (!read.ok) return read;
  const request = read.value;
  if (request === null || request.type !== 'error_tutoring')
    return { ok: false, error: 'not_found' };
  const reference = parseTutoringReference(request.reference);
  if (reference === null) {
    console.error('readTutoringRequest: malformed reference', request.id);
    return { ok: false, error: 'load_failed' };
  }
  return { ok: true, request, reference };
}
