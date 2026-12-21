export const STATEMENT_EXCERPT_LENGTH = 160;

/** The start of the statement for the selection list (CA-23), cut at a word when it can be. */
export function statementExcerpt(statement: string): string {
  const flat = statement.replace(/\s+/g, ' ').trim();
  if (flat.length <= STATEMENT_EXCERPT_LENGTH) return flat;
  const cut = flat.slice(0, STATEMENT_EXCERPT_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > STATEMENT_EXCERPT_LENGTH / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

const DAY_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});
const TIME_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

export function formatDay(date: Date): string {
  return DAY_FORMAT.format(date);
}

/** Tells apart two tutorings of the same day in the lists. */
export function formatDayTime(date: Date): string {
  return `${formatDay(date)} às ${TIME_FORMAT.format(date)}`;
}

export function formatCount(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
