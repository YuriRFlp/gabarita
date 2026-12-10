import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CONTENT_HASH_PATTERN, canonicalQuestionContent, formatContentHash } from './content-hash';
import type { QuestionOption } from './question-types';

const base = {
  examBoardId: 'fcc',
  format: 'multiple_choice' as const,
  baseText: 'Texto-base fictício sobre um sistema imaginário.',
  statement: 'Qual comando fictício lista as tabelas?',
  options: [
    { letter: 'A', text: 'LISTAR' },
    { letter: 'B', text: 'MOSTRAR' },
    { letter: 'C', text: 'EXIBIR' },
    { letter: 'D', text: 'VER' },
  ] satisfies QuestionOption[],
};

function contentHash(question: Parameters<typeof canonicalQuestionContent>[0]): string {
  const canonical = canonicalQuestionContent(question);
  return formatContentHash(createHash('sha256').update(canonical, 'utf8').digest('hex'));
}

describe('canonicalQuestionContent — CA-10', () => {
  it('ignores extra spaces, \\r\\n, non-breaking spaces and the Unicode form', () => {
    const noisy = {
      ...base,
      baseText: '  Texto-base   fictício sobre um sistema imaginário. \r\n',
      statement: 'Qual comando fictício lista as tabelas?'.normalize('NFD'),
      options: base.options.map((option) => ({ ...option, text: ` ${option.text}\t` })),
    };
    expect(canonicalQuestionContent(noisy)).toBe(canonicalQuestionContent(base));
    expect(contentHash(noisy)).toBe(contentHash(base));
  });

  it('treats \\r\\n and \\n line breaks alike', () => {
    const windows = { ...base, statement: 'Linha um\r\nLinha dois' };
    const unix = { ...base, statement: 'Linha um \n Linha dois' };
    expect(canonicalQuestionContent(windows)).toBe(canonicalQuestionContent(unix));
  });

  it.each([
    ['statement', { statement: 'Qual comando fictício lista as tabelaz?' }],
    ['option', { options: [...base.options.slice(0, 3), { letter: 'D' as const, text: 'VEJA' }] }],
    ['base text', { baseText: 'Texto-base fictício sobre um sistema imaginário!' }],
    ['board', { examBoardId: 'cebraspe' }],
    ['format', { format: 'true_false' as const, options: null }],
    ['missing base text', { baseText: null }],
  ])('changes the hash when the %s changes', (_, change) => {
    expect(contentHash({ ...base, ...change })).not.toBe(contentHash(base));
  });

  it('leaves answer key, annulled, commentary and topics out', () => {
    const withExtras = {
      ...base,
      answerKey: 'B',
      annulled: true,
      commentaryMd: 'x',
      topics: [{ topicId: 'redes' }],
    };
    expect(canonicalQuestionContent(withExtras)).toBe(canonicalQuestionContent(base));
  });

  it('formats the hash as v1: followed by 64 hex digits', () => {
    expect(contentHash(base)).toMatch(CONTENT_HASH_PATTERN);
  });
});
