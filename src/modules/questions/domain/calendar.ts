const DAY_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DAY_MS = 86_400_000;

/** Calendar day (YYYY-MM-DD) of an instant in America/Sao_Paulo, the study time zone (docs/04). */
export function calendarDate(instant: Date): string {
  const parts = new Map(DAY_PARTS.formatToParts(instant).map((part) => [part.type, part.value]));
  return `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`;
}

export function calendarYear(instant: Date): number {
  return Number(calendarDate(instant).slice(0, 4));
}

/** Shifts a YYYY-MM-DD calendar day; negative days go back. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export const OLDEST_ALLOWED_DATE = '2000-01-01';
