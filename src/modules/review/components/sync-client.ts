import { z } from 'zod';
import { offlineSnapshotSchema, type OfflineSnapshot } from '../actions/offline-snapshot-schema';
import { toSyncRequest, type SyncResponse } from '../actions/review-sync-schema';
import { syncBatches, type PendingReview } from '../domain';

// fetch of the offline routes (SPEC-021 § 5.2). Route Handlers, not Server Actions: their URL
// survives a deploy, so a cached shell of a previous build can still call them.

const SNAPSHOT_URL = '/api/review/snapshot';
const SYNC_URL = '/api/review/sync';

export type SyncFailureReason = 'unauthenticated' | 'unavailable';

const responseSchema: z.ZodType<SyncResponse> = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      status: z.enum(['applied', 'already_applied', 'stale', 'not_found', 'removed', 'rejected']),
    }),
  ),
});

function failureOf(response: Response): SyncFailureReason {
  return response.status === 401 ? 'unauthenticated' : 'unavailable';
}

export async function fetchSnapshot(): Promise<
  { ok: true; snapshot: OfflineSnapshot } | { ok: false; reason: SyncFailureReason }
> {
  try {
    const response = await fetch(SNAPSHOT_URL, { cache: 'no-store' });
    if (!response.ok) return { ok: false, reason: failureOf(response) };
    const parsed = offlineSnapshotSchema.safeParse(await response.json());
    return parsed.success
      ? { ok: true, snapshot: parsed.data }
      : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * Sends the reviews in batches, in reviewedAt order (CA-11). Stops at the first failure: what has
 * no result stays in the queue. An aborted send is a failure like a dropped connection: the
 * server may have written the batch, and sending it again answers already_applied.
 */
export async function sendEvents(
  events: ReadonlyArray<PendingReview>,
  options: { signal?: AbortSignal } = {},
): Promise<{ results: SyncResponse['results']; failure: SyncFailureReason | null }> {
  const { signal } = options;
  const results: Array<SyncResponse['results'][number]> = [];
  for (const batch of syncBatches(events)) {
    if (signal?.aborted) return { results, failure: 'unavailable' };
    try {
      const response = await fetch(SYNC_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toSyncRequest(batch)),
        signal,
      });
      if (!response.ok) return { results, failure: failureOf(response) };
      results.push(...responseSchema.parse(await response.json()).results);
    } catch {
      return { results, failure: 'unavailable' };
    }
  }
  return { results, failure: null };
}
