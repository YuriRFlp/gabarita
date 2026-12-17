import { createSupabaseServerClient } from '@/shared/supabase';
import { isSameOrigin, json, NO_STORE } from '../../http';

// The page erases the device's offline data only after this answers 204, so a failure here must
// never look like success (SPEC-021 § 11.3). The proxy answers first: 401 without a session, 503
// when the auth server is down.
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json({ error: 'forbidden' }, 403);
  const client = await createSupabaseServerClient();
  // Local scope: logging out on one device keeps the other devices signed in (SPEC-001, D-16).
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) {
    console.error('logout: failed to end the session', error.name, error.status);
    return json({ error: 'unavailable' }, 503);
  }
  return new Response(null, { status: 204, headers: NO_STORE });
}
