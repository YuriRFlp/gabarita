import { readAIMode, type AIMode } from '@/modules/ai';
import type { DbClient } from '@/shared/supabase';
import { TUTORING_MESSAGES } from './form-state';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

/** The tutor works only in manual mode (ADR-022 item 1); off and api explain why it is not there. */
export type TutorAvailability =
  { available: true; mode: 'manual' } | { available: false; mode: 'off' | 'api'; message: string };

export function tutorAvailability(mode: AIMode): TutorAvailability {
  switch (mode) {
    case 'manual':
      return { available: true, mode };
    case 'off':
      return { available: false, mode, message: TUTORING_MESSAGES.aiOff };
    case 'api':
      return { available: false, mode, message: TUTORING_MESSAGES.apiNotAvailable };
  }
}

/** Whether the tutor and its links show for the user (CA-13, CA-22). */
export async function getTutorAvailability(
  client: DbClient,
  userId: string,
): Promise<{ ok: true; value: TutorAvailability } | { ok: false; error: 'load_failed' }> {
  const mode = await readAIMode(client, userId);
  if (!mode.ok) return mode;
  return { ok: true, value: tutorAvailability(mode.value) };
}
