import Link from 'next/link';
import type { ReactNode } from 'react';
import { Notice } from '@/shared/ui';
import type { Review } from '../actions/get-review';
import { REVIEW_ROUTE } from '../actions/routes';
import { RatedStatus } from './RatedStatus';
import { ReviewCard } from './ReviewCard';
import { ReviewEmptyState } from './ReviewEmptyState';
import { ReviewQueueSummary } from './ReviewQueueSummary';
import { ReviewRatingForm, type RateAction } from './ReviewRatingForm';

export type ReviewViewProps = {
  result: { ok: true; value: Review } | { ok: false };
  rateAction: RateAction;
  /** Offline only: a button in place of the "Mostrar resposta" link. */
  revealControl?: (cardId: string) => ReactNode;
};

const TITLE = <h1 className="gb-page-header__title">Revisão</h1>;

/** /review (SPEC-023 § 5.4). Receives ready data, so the offline queue can reuse it (SPEC-021). */
export function ReviewView({ result, rateAction, revealControl }: ReviewViewProps) {
  if (!result.ok) {
    return (
      <div className="gb-review">
        <header className="gb-page-header">{TITLE}</header>
        <Notice kind="error">
          <p>Não foi possível carregar a revisão.</p>
          <Link href={REVIEW_ROUTE}>Tentar de novo</Link>
        </Notice>
      </div>
    );
  }

  const { queue, current, rated } = result.value;
  // The children keep their positions between renders, so the rating forms keep their state when
  // the card changes under them.
  return (
    <div className="gb-review">
      <header className="gb-page-header">
        {TITLE}
        {queue.hasCards ? (
          <ReviewQueueSummary
            counts={queue.counts}
            newWaiting={current === null ? 0 : queue.newWaiting}
          />
        ) : null}
      </header>
      {rated ? <RatedStatus /> : null}
      {current === null ? (
        <ReviewEmptyState queue={queue} focus={rated} />
      ) : (
        <ReviewCard current={current} focus={rated} revealControl={revealControl} />
      )}
      <ReviewRatingForm rating={current?.revealed?.rating ?? null} action={rateAction} />
    </div>
  );
}
