import { createSupabaseServerClient, type DbClient } from '@/shared/supabase';

// Responses carry the user's cards or session: neither the browser, the service worker nor a proxy
// may keep them.
export const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export const unauthenticated = () => json({ error: 'unauthenticated' }, 401);

/** The proxy already answers 401 without a session; this guards a handler reached otherwise. */
export async function sessionUser(): Promise<{ client: DbClient; userId: string } | null> {
  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  return data.user ? { client, userId: data.user.id } : null;
}

/**
 * Route Handlers lack the origin check Server Actions have (ADR-027 item 4). Browsers send Origin
 * on every POST, so a missing one is refused as well.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (origin === null) return false;
  const host =
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function isJson(request: Request): boolean {
  const type = request.headers.get('content-type') ?? '';
  return type.split(';', 1)[0]?.trim().toLowerCase() === 'application/json';
}
