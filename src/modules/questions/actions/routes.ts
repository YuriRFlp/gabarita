import type { PracticeLayer } from '../domain';

export const QUESTIONS_ROUTE = '/questions';
export const IMPORT_ROUTE = '/questions/import';
export const GENERATE_ROUTE = '/questions/generate';
export const REVIEW_ROUTE = '/questions/review';
export const PRACTICE_ROUTE = '/questions/practice';
export const EXTERNAL_RESULTS_ROUTE = '/questions/external';
export const EXPORT_ROUTE = '/questions/export';

export function importRequestRoute(requestId: string): string {
  return `${IMPORT_ROUTE}/${requestId}`;
}

export function paperDetailRoute(paperId: string): string {
  return `/questions/papers/${paperId}`;
}

/** The explicit practice filter as it travels in the URL; absent keys fall back to the defaults. */
export type PracticeUrlFilter = {
  topicId: string;
  examBoardIds?: ReadonlyArray<string>;
  layer?: PracticeLayer;
  sinceYear?: number;
};

/** /questions/practice?topic=&board=&layer=&since=[&answer=] (CA-39). */
export function practiceRoute(filter: PracticeUrlFilter, answerId?: string): string {
  const params = new URLSearchParams({ topic: filter.topicId });
  if (filter.examBoardIds && filter.examBoardIds.length > 0) {
    params.set('board', filter.examBoardIds.join(','));
  }
  if (filter.layer) params.set('layer', filter.layer);
  if (filter.sinceYear !== undefined) params.set('since', String(filter.sinceYear));
  if (answerId) params.set('answer', answerId);
  return `${PRACTICE_ROUTE}?${params.toString()}`;
}

export function generateRoute(prefill: { topicId?: string; examBoardId?: string } = {}): string {
  const params = new URLSearchParams();
  if (prefill.topicId) params.set('topic', prefill.topicId);
  if (prefill.examBoardId) params.set('board', prefill.examBoardId);
  const query = params.toString();
  return query ? `${GENERATE_ROUTE}?${query}` : GENERATE_ROUTE;
}

export function externalResultsRoute(prefill: { topicId?: string } = {}): string {
  return prefill.topicId
    ? `${EXTERNAL_RESULTS_ROUTE}?${new URLSearchParams({ topic: prefill.topicId }).toString()}`
    : EXTERNAL_RESULTS_ROUTE;
}
