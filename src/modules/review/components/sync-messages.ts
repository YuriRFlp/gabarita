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
