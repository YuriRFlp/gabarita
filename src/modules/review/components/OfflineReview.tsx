'use client';

import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button, EmptyState } from '@/shared/ui';
import type { OfflineSnapshot } from '../actions/offline-snapshot-schema';
import { INVALID_RATING_MESSAGE, rateCardSchema } from '../actions/rate-card-schema';
import type { RatingState } from '../actions/rating-state';
import { pendingReviewFor, type ReviewQueue } from '../domain';
import { OfflineNotice } from './OfflineNotice';
import { PendingSyncNotice } from './PendingSyncNotice';
import { ReviewHeading } from './ReviewHeading';
import { ReviewView } from './ReviewView';
import { describeLearningWaiting } from './format';
import { buildOfflineReviewModel, type Reveal } from './offline-review-model';
import { readSnapshot } from './offline-store';
import { usePendingSync } from './use-pending-sync';

const NOTHING_DOWNLOADED =
  'Nada foi baixado para revisar sem conexão. Abra a Revisão com internet.';
const SAVE_FAILED_MESSAGE = 'Não foi possível guardar a nota neste aparelho. Tente de novo.';

function subscribeToConnection(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeToConnection,
    () => navigator.onLine,
    () => true,
  );
}

/** The states without a card, with the same header as ReviewView. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="gb-review">
      <header className="gb-page-header">
        <h1 className="gb-page-header__title">Revisão</h1>
      </header>
      {children}
    </div>
  );
}

function AllReviewed({ next, focus }: { next: ReviewQueue['next']; focus: boolean }) {
  return (
    <Frame>
      <div className="gb-review__current">
        <ReviewHeading focus={focus}>Fila de hoje</ReviewHeading>
        <EmptyState title="Você revisou tudo o que foi baixado.">
          {next?.kind === 'learning' ? <p>{describeLearningWaiting(next.count, next.at)}</p> : null}
        </EmptyState>
      </div>
    </Frame>
  );
}

function Downloaded({ initial, fromOther }: { initial: OfflineSnapshot; fromOther: boolean }) {
  const online = useOnline();
  const [snapshot, setSnapshot] = useState(initial);
  const { pending, messages, sending, send, add } = usePendingSync(snapshot.userId, (settled) => {
    if (settled.snapshot) setSnapshot(settled.snapshot);
  });
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [ratings, setRatings] = useState(0);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const onOnline = () => void send(false);
    if (navigator.onLine) void send(false);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [send]);

  const { review, card } = buildOfflineReviewModel({
    snapshot,
    pending,
    reveal,
    rated: ratings > 0,
    now,
  });

  /** Takes the place of the Server Action: the rating is kept on the device. */
  async function rate(_previous: RatingState, formData: FormData): Promise<RatingState> {
    if (!card || !reveal) return { status: 'idle' };
    const reviewedAt = new Date();
    const rating = rateCardSchema.shape.rating.safeParse(formData.get('rating'));
    if (!rating.success) {
      return { status: 'error', message: INVALID_RATING_MESSAGE, cardId: card.id };
    }
    try {
      await add(pendingReviewFor(card, { id: reveal.eventId, rating: rating.data, reviewedAt }));
    } catch (error) {
      console.error('OfflineReview: rating not stored', error);
      return { status: 'error', message: SAVE_FAILED_MESSAGE, cardId: card.id };
    }
    setReveal(null);
    setNow(reviewedAt);
    setRatings((count) => count + 1);
    return { status: 'idle' };
  }

  const revealButton = (cardId: string) => (
    <Button
      onClick={() => {
        const at = new Date();
        setNow(at);
        setReveal({ cardId, at, eventId: crypto.randomUUID() });
      }}
    >
      Mostrar resposta
    </Button>
  );

  return (
    <>
      <OfflineNotice
        online={online}
        generatedAt={new Date(snapshot.generatedAt)}
        fromOther={fromOther}
      />
      <PendingSyncNotice
        count={pending.length}
        sending={sending}
        onSend={() => void send(true)}
        messages={messages}
      />
      {review.current === null ? (
        <AllReviewed next={review.queue.next} focus={review.rated} />
      ) : (
        // A new key after each rating: the same card can come straight back, and its front must
        // take the focus again.
        <ReviewView
          key={ratings}
          result={{ ok: true, value: review }}
          rateAction={rate}
          revealControl={revealButton}
        />
      )}
    </>
  );
}

type Loaded = { snapshot: OfflineSnapshot | null; fromOther: boolean };

/**
 * /review/offline (SPEC-021): the document carries no personal data; the queue comes from the
 * snapshot stored on the device.
 */
export function OfflineReview() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  const load = useCallback(async (): Promise<Loaded> => {
    const fromOther = new URLSearchParams(window.location.search).get('from') === 'other';
    try {
      return { snapshot: await readSnapshot(), fromOther };
    } catch (error) {
      console.error('OfflineReview: could not read the snapshot', error);
      return { snapshot: null, fromOther };
    }
  }, []);

  useEffect(() => {
    void load().then(setLoaded);
  }, [load]);

  if (loaded === null) {
    return (
      <Frame>
        <p className="gb-review__text">Carregando a revisão…</p>
      </Frame>
    );
  }
  if (loaded.snapshot === null || loaded.snapshot.cards.length === 0) {
    return (
      <Frame>
        <EmptyState title={NOTHING_DOWNLOADED} />
      </Frame>
    );
  }
  return <Downloaded initial={loaded.snapshot} fromOther={loaded.fromOther} />;
}
