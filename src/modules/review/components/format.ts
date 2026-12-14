import type { ReviewBack } from '../actions/get-review';

const CLOCK = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
});

const DAY = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** "09h21", in Brasília. */
export function formatClock(instant: Date): string {
  return CLOCK.format(instant).replace(':', 'h');
}

/** "2026-12-16" → "16/12/2026". */
export function formatCalendarDay(date: string): string {
  return date.split('-').reverse().join('/');
}

export function describeNewWaiting(count: number): string {
  return count === 1
    ? '1 novo aguarda os próximos dias'
    : `${count} novos aguardam os próximos dias`;
}

export function describeLearningWaiting(count: number, at: Date): string {
  return count === 1
    ? `1 cartão volta às ${formatClock(at)}`
    : `${count} cartões voltam a partir das ${formatClock(at)}`;
}

const CONFIDENCE_PHRASES = {
  guess: 'com chute',
  doubt: 'com dúvida',
  certain: 'com certeza',
} as const;

type LastAnswer = NonNullable<Extract<ReviewBack, { type: 'question' }>['lastAnswer']>;

/** "Sua última resposta: D, errada, com dúvida, em 12/12/2026". */
export function describeLastAnswer(last: LastAnswer, spoken: (letter: string) => string): string {
  const parts = [
    last.answer === null ? 'em branco' : spoken(last.answer),
    last.answer === null || last.correct === null ? null : last.correct ? 'certa' : 'errada',
    last.confidence === null ? null : CONFIDENCE_PHRASES[last.confidence],
    `em ${DAY.format(last.answeredAt)}`,
  ];
  return `Sua última resposta: ${parts.filter(Boolean).join(', ')}`;
}
