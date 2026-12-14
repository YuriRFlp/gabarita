import { z } from 'zod';

export const rateCardSchema = z.strictObject({
  cardId: z.uuid(),
  eventId: z.uuid(),
  rating: z.coerce.number().pipe(z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])),
  /** '' when the card was never reviewed. */
  expectedLastReview: z.union([z.literal(''), z.iso.datetime({ offset: true })]),
});

export const INVALID_RATING_MESSAGE = 'Não foi possível registrar a nota. Recarregue a página.';
