export const TUTOR_ROUTE = '/questions/tutor';

/** The selection page; with a question id, that question comes checked (CA-22). */
export function tutorHref(questionId?: string): string {
  return questionId
    ? `${TUTOR_ROUTE}?${new URLSearchParams({ q: questionId }).toString()}`
    : TUTOR_ROUTE;
}

export function tutoringHref(requestId: string): string {
  return `${TUTOR_ROUTE}/${encodeURIComponent(requestId)}`;
}
