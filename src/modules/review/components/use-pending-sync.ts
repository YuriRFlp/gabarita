'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { watchOfflineClearing } from '@/shared/utils/offline-storage';
import type { OfflineSnapshot } from '../actions/offline-snapshot-schema';
import type { PendingReview } from '../domain';
import { addPendingEvent, readPendingEvents, settlePending } from './offline-store';
import { sendEvents } from './sync-client';
import { SEND_FAILED_MESSAGE, SIGN_IN_MESSAGE, describeIgnored } from './sync-messages';

type Settled = {
  /** The server wrote at least one review. */
  applied: boolean;
  /** The stored snapshot with the answers carried into it. */
  snapshot: OfflineSnapshot | null;
};

/** The pending reviews of an account and how they are sent. */
export function usePendingSync(userId: string, onSettled?: (settled: Settled) => void) {
  const [pending, setPending] = useState<ReadonlyArray<PendingReview>>([]);
  const [messages, setMessages] = useState<ReadonlyArray<string>>([]);
  const [sending, setSending] = useState(false);
  const inFlight = useRef<Promise<void> | null>(null);
  const settled = useRef(onSettled);
  useEffect(() => {
    settled.current = onSettled;
  });

  useEffect(() => {
    readPendingEvents(userId).then(setPending, (error: unknown) =>
      console.error('usePendingSync: could not read the pending reviews', error),
    );
  }, [userId]);

  /** `manual` is "Enviar agora": only then a network failure is worth telling. */
  const send = useCallback(
    (manual: boolean): Promise<void> => {
      // A second trigger (the online event during a manual send) joins the one running.
      if (inFlight.current) return inFlight.current;
      const run = async () => {
        const cleared = watchOfflineClearing();
        const events = await readPendingEvents(userId);
        if (events.length === 0) {
          setPending(events);
          return;
        }
        setSending(true);
        const { results, failure } = await sendEvents(events);
        // "Sair" happened while sending, maybe in another tab: nothing is written back (CA-16).
        if (cleared()) return;
        const { queue, ignored, snapshot } = await settlePending(userId, results);
        // Together with setPending, so no render sees the new snapshot with the old queue.
        setPending(queue);
        settled.current?.({
          applied: results.some((result) => result.status === 'applied'),
          snapshot,
        });
        const next = describeIgnored(ignored);
        if (failure === 'unauthenticated') next.push(SIGN_IN_MESSAGE);
        if (failure === 'unavailable' && manual) next.push(SEND_FAILED_MESSAGE);
        setMessages(next);
      };
      inFlight.current = run()
        .catch((error: unknown) => console.error('usePendingSync: could not send', error))
        .finally(() => {
          inFlight.current = null;
          setSending(false);
        });
      return inFlight.current;
    },
    [userId],
  );

  const add = useCallback(
    async (event: PendingReview) => {
      setPending(await addPendingEvent(userId, event));
    },
    [userId],
  );

  return { pending, messages, sending, send, add };
}
