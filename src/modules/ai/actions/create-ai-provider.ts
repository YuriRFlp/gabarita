import type { DbClient } from '@/shared/supabase';
import { insertAIRequest } from '../data/ai-requests-repository';
import type { AIMode, AIProvider, AIRequestInput, AIRequestStarted } from '../domain';

// No 'use server': it takes the Supabase client, so it must never become a browser endpoint (P-9).

/** ADR-002: manual stores the request and hands the prompt back; off refuses; api is not built yet. */
export function createAIProvider(client: DbClient, mode: AIMode): AIProvider {
  switch (mode) {
    case 'off':
      return { mode, start: async () => ({ ok: false, error: 'ai_off' }) };
    case 'api':
      return { mode, start: async () => ({ ok: false, error: 'api_not_available' }) };
    case 'manual':
      return {
        mode,
        start: async (input: AIRequestInput): Promise<AIRequestStarted> => {
          const inserted = await insertAIRequest(client, { ...input, mode });
          if (!inserted.ok) return { ok: false, error: 'write_failed' };
          return { ok: true, delivery: 'manual', requestId: inserted.id, prompt: input.prompt };
        },
      };
  }
}
