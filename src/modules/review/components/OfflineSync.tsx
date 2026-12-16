'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { watchOfflineClearing } from '@/shared/utils/offline-storage';
import { PendingSyncNotice } from './PendingSyncNotice';
import { discardOtherAccounts, writeSnapshot } from './offline-store';
import { refreshOfflineShell, registerServiceWorker } from './service-worker';
import { fetchSnapshot } from './sync-client';
import { describeDiscarded } from './sync-messages';
import { usePendingSync } from './use-pending-sync';

async function downloadSnapshot(userId: string, cleared: () => boolean): Promise<void> {
  const fetched = await fetchSnapshot();
  if (cleared()) return;
  if (fetched.ok && fetched.snapshot.userId === userId) await writeSnapshot(fetched.snapshot);
}

/**
 * Mounted by /review (SPEC-021 § 5.2): registers the service worker, sends what is pending and
 * downloads the snapshot again, on arrival, when connected again and when the page is hidden.
 */
export function OfflineSync({ userId }: { userId: string }) {
  const router = useRouter();
  const { pending, messages, sending, send } = usePendingSync(userId, ({ applied }) => {
    if (applied) router.refresh();
  });
  const [discarded, setDiscarded] = useState(0);

  useEffect(() => {
    const cleared = watchOfflineClearing();
    const quietly = (work: Promise<void>) =>
      work.catch((error: unknown) => console.error('OfflineSync: offline data not updated', error));
    const update = async () => {
      const count = await discardOtherAccounts(userId);
      if (count > 0) setDiscarded(count);
      await send(false);
      await downloadSnapshot(userId, cleared);
    };
    const arrive = async () => {
      await update();
      await refreshOfflineShell();
    };
    const onOnline = () => void quietly(arrive());
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void quietly(update());
    };

    registerServiceWorker();
    void quietly(arrive());
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId, send]);

  return (
    <PendingSyncNotice
      count={pending.length}
      sending={sending}
      onSend={() => void send(true)}
      messages={discarded > 0 ? [describeDiscarded(discarded), ...messages] : messages}
    />
  );
}
