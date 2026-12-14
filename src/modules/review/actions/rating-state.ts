/** State of the rating forms under useActionState; a success redirects instead of returning. */
export type RatingState =
  | { status: 'idle' }
  /** cardId is absent when the form could not be read. */
  | { status: 'error'; message: string; cardId?: string };

export const INITIAL_RATING_STATE: RatingState = { status: 'idle' };
