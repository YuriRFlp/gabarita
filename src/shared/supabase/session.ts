import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { readEnv } from '@/shared/utils/env';
import type { DbClient } from './types';

export type ProxySession = {
  response: NextResponse;
  client: DbClient;
  user: { id: string } | null;
  /** The auth server could not answer: a missing user says nothing about the session. */
  authUnavailable: boolean;
};

/**
 * A network failure or a server error, as opposed to a missing, expired or invalid session (those
 * come back as 4xx). Only the former may keep a signed-in device from being treated as signed out.
 * When in doubt (no status at all) it answers "unavailable": the cost is keeping the data.
 */
export function isAuthUnavailable(error: { name?: string; status?: number } | null): boolean {
  if (!error) return false;
  if (error.name === 'AuthRetryableFetchError') return true;
  return error.status === undefined || error.status === 0 || error.status >= 500;
}

/** Refreshes the session in the proxy; the returned response carries the updated session cookies. */
export async function refreshSession(request: NextRequest): Promise<ProxySession> {
  const env = readEnv();
  let response = NextResponse.next({ request });
  const client = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          for (const { name, value } of toSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        },
      },
    },
  );
  // getUser validates the token with the auth server; getSession only reads the cookie and must not gate access.
  const { data, error } = await client.auth.getUser();
  return {
    response,
    client,
    user: data.user ? { id: data.user.id } : null,
    authUnavailable: !data.user && isAuthUnavailable(error),
  };
}
