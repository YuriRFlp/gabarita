export const REVIEW_ROUTE = '/review';

/** Where a registered rating lands, so the page can announce it. */
export const RATED_ROUTE = `${REVIEW_ROUTE}?rated=1`;

export function revealRoute(cardId: string): string {
  return `${REVIEW_ROUTE}?${new URLSearchParams({ card: cardId, reveal: '1' }).toString()}`;
}
