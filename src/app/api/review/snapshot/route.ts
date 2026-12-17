import { getOfflineSnapshot } from '@/modules/review';
import { json, sessionUser, unauthenticated } from '../../http';

export async function GET(): Promise<Response> {
  const session = await sessionUser();
  if (!session) return unauthenticated();
  const snapshot = await getOfflineSnapshot(session.client, session.userId, new Date());
  if (!snapshot.ok) return json({ error: 'unavailable' }, 503);
  return json(snapshot.value);
}
