import { watchOfflineClearing } from '@/shared/utils/offline-storage';
import { settle } from '../domain';
import { readStoredPending, settlePending } from './offline-store';
import { sendEvents } from './sync-client';
import {
  SENDING_REVIEWS_LABEL,
  UNSENT_CANCEL_LABEL,
  UNSENT_CONFIRM_LABEL,
  UNSENT_TITLE,
  describeUnsent,
  type UnsentReason,
  type UnsentReviews,
} from './sync-messages';

// "Sair" with reviews not sent yet (SPEC-021 § 10): send them first, and tell what is left.

export const LOGOUT_SYNC_TIMEOUT_MS = 10_000; // Q11

export type { UnsentReason, UnsentReviews };

/** Never rejects; null when the queue is empty, unreadable, fully answered or cleared meanwhile. */
export async function sendBeforeLogout(
  options: { timeoutMs?: number; onSending?: () => void } = {},
): Promise<UnsentReviews | null> {
  const { timeoutMs = LOGOUT_SYNC_TIMEOUT_MS, onSending } = options;
  try {
    const cleared = watchOfflineClearing();
    const stored = await readStoredPending();
    if (stored === null || stored.events.length === 0) return null;

    onSending?.();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let sent: Awaited<ReturnType<typeof sendEvents>>;
    try {
      sent = await sendEvents(stored.events, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
    // Another tab signed out while sending: the data is gone, and nothing is written back (CA-29).
    if (cleared()) return null;

    let queue: ReadonlyArray<unknown>;
    try {
      // The stored owner, not the session's: another account's reviews came back not_found (Q10).
      ({ queue } = await settlePending(stored.userId, sent.results));
    } catch (error) {
      // What is left can still be counted, so the warning stays right.
      console.error('sendBeforeLogout: the answers were not stored', error);
      ({ queue } = settle(stored.events, sent.results));
    }
    if (queue.length === 0) return null;

    // No failure means every event sent was answered: what is left came in from another tab.
    let reason: UnsentReason | null = null;
    if (sent.failure !== null) reason = controller.signal.aborted ? 'timeout' : sent.failure;
    return { count: queue.length, reason };
  } catch (error) {
    // A queue that cannot be read cannot be sent either; signing out goes on (§ 10.3, item 7).
    console.error('sendBeforeLogout: the pending reviews could not be checked', error);
    return null;
  }
}

/** Same shape as auth's LeaveCheck, without importing auth. */
export async function unsentReviewsWarning(report: { busy: (label: string) => void }): Promise<{
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
} | null> {
  const unsent = await sendBeforeLogout({ onSending: () => report.busy(SENDING_REVIEWS_LABEL) });
  if (unsent === null) return null;
  return {
    title: UNSENT_TITLE,
    description: describeUnsent(unsent),
    confirmLabel: UNSENT_CONFIRM_LABEL,
    cancelLabel: UNSENT_CANCEL_LABEL,
  };
}
