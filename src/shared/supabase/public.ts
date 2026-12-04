import { createClient } from '@supabase/supabase-js';
import { readEnv } from '@/shared/utils/env';
import type { DbClient } from './types';

/** Publishable key, no cookies and no stored session: for server code that runs without a user. */
export function createSupabasePublicClient(): DbClient {
  const env = readEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
