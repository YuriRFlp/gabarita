import type { IgnoredCounts, IgnoredStatus } from '../domain';

export const SIGN_IN_MESSAGE = 'Entre de novo para enviar as revisões.';
export const SEND_FAILED_MESSAGE =
  'Não foi possível enviar agora. As revisões continuam guardadas neste aparelho.';

const REASONS: Readonly<Record<IgnoredStatus, string>> = {
  stale: 'o cartão foi avaliado em outra aba ou aparelho',
  removed: 'o cartão saiu da revisão porque a questão foi marcada como desatualizada ou anulada',
  rejected: 'o relógio do aparelho estava adiantado',
  not_found: 'cartão não encontrado',
};

function reviews(count: number): string {
  return count === 1 ? '1 revisão' : `${count} revisões`;
}

export function describePending(count: number): string {
  return `${reviews(count)} aguardando envio`;
}

/** One sentence per reason that ignored at least one review (CA-12). */
export function describeIgnored(ignored: IgnoredCounts): string[] {
  return (Object.keys(REASONS) as IgnoredStatus[])
    .filter((status) => ignored[status] > 0)
    .map((status) => {
      const count = ignored[status];
      return `${reviews(count)} ${count === 1 ? 'ignorada' : 'ignoradas'}: ${REASONS[status]}.`;
    });
}

export function describeDiscarded(count: number): string {
  return count === 1
    ? '1 revisão de outra conta foi descartada.'
    : `${count} revisões de outra conta foram descartadas.`;
}

// "Sair" with reviews not sent (SPEC-021 § 10.7).
/** null: the send went through, and what is left was added meanwhile, in another tab. */
export type UnsentReason = 'unavailable' | 'unauthenticated' | 'timeout';
export type UnsentReviews = { count: number; reason: UnsentReason | null };

export const SENDING_REVIEWS_LABEL = 'Enviando revisões…';
export const UNSENT_TITLE = 'Sair sem enviar as revisões?';
export const UNSENT_CONFIRM_LABEL = 'Sair e apagar';
export const UNSENT_CANCEL_LABEL = 'Cancelar';

const UNSENT_REASONS: Readonly<Record<UnsentReason, (one: boolean) => string>> = {
  unavailable: (one) =>
    `Não foi possível ${one ? 'enviá-la' : 'enviá-las'} agora; cancele para tentar de novo com internet.`,
  unauthenticated: (one) =>
    `Sua sessão expirou; cancele e entre de novo para ${one ? 'enviá-la' : 'enviá-las'}.`,
  timeout: () => 'O envio não terminou a tempo; cancele para tentar de novo com internet.',
};

/** How many reviews would be lost, then why they were not sent, when there is a why. */
export function describeUnsent({ count, reason }: UnsentReviews): string {
  const one = count === 1;
  const lost = one
    ? '1 revisão feita neste aparelho ainda não foi enviada e será apagada se você sair.'
    : `${count} revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair.`;
  return reason === null ? lost : `${lost} ${UNSENT_REASONS[reason](one)}`;
}
