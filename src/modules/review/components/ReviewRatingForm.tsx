'use client';

import { CircleX } from 'lucide-react';
import { useActionState, useEffect, useRef } from 'react';
import { Button, Notice } from '@/shared/ui';
import type { RatingPanel } from '../actions/get-review';
import { INITIAL_RATING_STATE, type RatingState } from '../actions/rating-state';

export type RateAction = (previous: RatingState, formData: FormData) => Promise<RatingState>;

const RATING_LABELS = [
  [1, 'Errei'],
  [2, 'Difícil'],
  [3, 'Bom'],
  [4, 'Fácil'],
] as const;

type ReviewRatingFormProps = {
  /** null while the answer is hidden: only an error from the last rating is shown. */
  rating: RatingPanel | null;
  /** A Server Action received from a Server Component, so the forms also post without JavaScript. */
  action: RateAction;
};

export function ReviewRatingForm({ rating, action }: ReviewRatingFormProps) {
  const [state, submit, pending] = useActionState(action, INITIAL_RATING_STATE);
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === 'error') notice.current?.focus();
  }, [state]);

  // An error stays through the refresh that brings the next card, not into another card's back.
  const showError =
    state.status === 'error' &&
    (rating === null || state.cardId === undefined || state.cardId === rating.cardId);

  return (
    <>
      {showError ? (
        <Notice kind="error" ref={notice} tabIndex={-1} resetKey={state}>
          {state.message}
        </Notice>
      ) : null}
      {rating === null ? null : (
        <div className="gb-rating" role="group" aria-label="Sua nota" aria-busy={pending}>
          {RATING_LABELS.map(([value, label]) => (
            <form key={value} action={submit} className="gb-rating__form">
              <input type="hidden" name="cardId" value={rating.cardId} />
              <input type="hidden" name="eventId" value={rating.eventId} />
              <input type="hidden" name="expectedLastReview" value={rating.expectedLastReview} />
              <input type="hidden" name="rating" value={value} />
              <Button
                type="submit"
                variant="secondary"
                className={
                  value === 1 ? 'gb-rating__button gb-rating__button--again' : 'gb-rating__button'
                }
                icon={value === 1 ? <CircleX aria-hidden="true" strokeWidth={2} /> : undefined}
                disabled={pending}
              >
                <span>
                  {label} · <span className="gb-rating__interval">{rating.intervals[value]}</span>
                </span>
              </Button>
            </form>
          ))}
        </div>
      )}
    </>
  );
}
