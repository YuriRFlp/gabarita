'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { applyReviewEvents, readCard, readFsrsSettings } from '../data/review-repository';
import { isCardReviewable, scheduleReview } from '../domain';
import { INVALID_RATING_MESSAGE, rateCardSchema } from './rate-card-schema';
import type { RatingState } from './rating-state';
import { RATED_ROUTE, REVIEW_ROUTE } from './routes';
import { requireUser } from './session';

const NOT_FOUND_MESSAGE = 'Cartão não encontrado.';
const REMOVED_MESSAGE =
  'Este cartão saiu da revisão porque a questão foi marcada como desatualizada ou anulada.';
const STALE_MESSAGE = 'Este cartão já foi avaliado em outra aba ou aparelho.';
const SAVE_FAILED_MESSAGE = 'Não foi possível registrar a nota. Tente de novo.';

function formEntries(formData: FormData): Record<string, FormDataEntryValue> {
  // Next adds its own $ACTION_ fields to the form; they are not part of the input.
  return Object.fromEntries([...formData].filter(([name]) => !name.startsWith('$ACTION')));
}

function failure(message: string, cardId: string): RatingState {
  return { status: 'error', message, cardId };
}

/** The card shown is out of date: the page is rendered again with the queue as it is now. */
function outdatedScreen(message: string, cardId: string): RatingState {
  revalidatePath(REVIEW_ROUTE);
  return failure(message, cardId);
}

/**
 * Rates a card (CA-18 to CA-22): the next state is computed here from the stored one, and written
 * with its log in one transaction, only if nobody rated the card since it was shown.
 */
export async function rateCard(_previous: RatingState, formData: FormData): Promise<RatingState> {
  const parsed = rateCardSchema.safeParse(formEntries(formData));
  if (!parsed.success) return { status: 'error', message: INVALID_RATING_MESSAGE };
  const { cardId, eventId, rating, expectedLastReview } = parsed.data;

  const { client, userId } = await requireUser();
  const [card, settings] = await Promise.all([
    readCard(client, userId, cardId),
    readFsrsSettings(client, userId),
  ]);
  if (!card.ok || !settings.ok) return failure(SAVE_FAILED_MESSAGE, cardId);
  if (!card.value) return outdatedScreen(NOT_FOUND_MESSAGE, cardId);
  if (!isCardReviewable(card.value)) return outdatedScreen(REMOVED_MESSAGE, cardId);

  const scheduled = scheduleReview(cardId, card.value.fsrs, rating, new Date(), settings.value);
  const applied = await applyReviewEvents(client, [
    {
      id: eventId,
      cardId,
      expectedLastReview: expectedLastReview === '' ? null : new Date(expectedLastReview),
      card: scheduled.card,
      log: scheduled.log,
    },
  ]);
  const status = applied.ok ? applied.value[0]?.status : undefined;
  if (status === undefined) return failure(SAVE_FAILED_MESSAGE, cardId);
  if (status === 'stale') return outdatedScreen(STALE_MESSAGE, cardId);
  if (status === 'not_found') return outdatedScreen(NOT_FOUND_MESSAGE, cardId);

  revalidatePath('/topics', 'layout');
  redirect(RATED_ROUTE);
}
