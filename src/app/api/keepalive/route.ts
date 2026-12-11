import { createHash, timingSafeEqual } from 'node:crypto';
import { createSupabasePublicClient, pingDatabase } from '@/shared/supabase';

// Hashing first gives both sides the same length, which timingSafeEqual requires.
function isAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || header === null) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return new Response(null, { status: 401 });
  }
  try {
    const healthy = await pingDatabase(createSupabasePublicClient());
    // Nothing is logged: error objects can echo request details, and the response stays opaque.
    if (!healthy) return Response.json({ ok: false }, { status: 503 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
