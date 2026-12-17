import { syncReviewEvents } from '@/modules/review';
import { isJson, isSameOrigin, json, sessionUser, unauthenticated } from '../../http';

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json({ error: 'forbidden' }, 403);
  if (!isJson(request)) return json({ error: 'unsupported_media_type' }, 415);
  const session = await sessionUser();
  if (!session) return unauthenticated();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid' }, 400);
  }
  const result = await syncReviewEvents(session.client, session.userId, body, new Date());
  if (result.ok) return json(result.value);
  return result.error === 'invalid'
    ? json({ error: 'invalid' }, 400)
    : json({ error: 'unavailable' }, 503);
}
