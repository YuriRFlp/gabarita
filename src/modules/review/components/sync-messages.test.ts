import { describe, expect, it } from 'vitest';
import {
  describeDiscarded,
  describeIgnored,
  describePending,
  describeUnsent,
} from './sync-messages';

const none = { stale: 0, not_found: 0, removed: 0, rejected: 0 };

describe('sync messages (CA-12, CA-16)', () => {
  it.each([
    ['stale', 'o cartão foi avaliado em outra aba ou aparelho.'],
    [
      'removed',
      'o cartão saiu da revisão porque a questão foi marcada como desatualizada ou anulada.',
    ],
    ['rejected', 'o relógio do aparelho estava adiantado.'],
    ['not_found', 'cartão não encontrado.'],
  ])('explains %s in the singular and in the plural', (status, reason) => {
    expect(describeIgnored({ ...none, [status]: 1 })).toEqual([`1 revisão ignorada: ${reason}`]);
    expect(describeIgnored({ ...none, [status]: 2 })).toEqual([`2 revisões ignoradas: ${reason}`]);
  });

  it('says nothing when nothing was ignored', () => {
    expect(describeIgnored(none)).toEqual([]);
  });

  it('counts pending and discarded reviews', () => {
    expect(describePending(1)).toBe('1 revisão aguardando envio');
    expect(describePending(3)).toBe('3 revisões aguardando envio');
    expect(describeDiscarded(1)).toBe('1 revisão de outra conta foi descartada.');
    expect(describeDiscarded(2)).toBe('2 revisões de outra conta foram descartadas.');
  });
});

describe('unsent reviews before "Sair" (SPEC-021 CA-22, CA-23, CA-25)', () => {
  it('counts what would be lost and says why, in the plural', () => {
    expect(describeUnsent({ count: 2, reason: 'unavailable' })).toBe(
      '2 revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair. Não foi possível enviá-las agora; cancele para tentar de novo com internet.',
    );
    expect(describeUnsent({ count: 3, reason: 'unauthenticated' })).toBe(
      '3 revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair. Sua sessão expirou; cancele e entre de novo para enviá-las.',
    );
    expect(describeUnsent({ count: 4, reason: 'timeout' })).toBe(
      '4 revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair. O envio não terminou a tempo; cancele para tentar de novo com internet.',
    );
  });

  it('agrees in the singular', () => {
    expect(describeUnsent({ count: 1, reason: 'unavailable' })).toBe(
      '1 revisão feita neste aparelho ainda não foi enviada e será apagada se você sair. Não foi possível enviá-la agora; cancele para tentar de novo com internet.',
    );
    expect(describeUnsent({ count: 1, reason: 'unauthenticated' })).toBe(
      '1 revisão feita neste aparelho ainda não foi enviada e será apagada se você sair. Sua sessão expirou; cancele e entre de novo para enviá-la.',
    );
    expect(describeUnsent({ count: 1, reason: 'timeout' })).toBe(
      '1 revisão feita neste aparelho ainda não foi enviada e será apagada se você sair. O envio não terminou a tempo; cancele para tentar de novo com internet.',
    );
  });

  it('gives no reason when the send went through and the rest came in meanwhile (§ 10.6)', () => {
    expect(describeUnsent({ count: 1, reason: null })).toBe(
      '1 revisão feita neste aparelho ainda não foi enviada e será apagada se você sair.',
    );
    expect(describeUnsent({ count: 2, reason: null })).toBe(
      '2 revisões feitas neste aparelho ainda não foram enviadas e serão apagadas se você sair.',
    );
  });
});
