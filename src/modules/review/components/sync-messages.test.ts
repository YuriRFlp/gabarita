import { describe, expect, it } from 'vitest';
import { describeDiscarded, describeIgnored, describePending } from './sync-messages';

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
