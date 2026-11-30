import { describe, expect, it } from 'vitest';
import {
  MAX_SHOWN_ISSUES,
  describeIssue,
  describeIssues,
  describeWarning,
  hiddenIssuesSummary,
} from './import-messages';
import type { ImportIssue } from './question-types';

const q = (questionNumber: number | null, index = 0) => ({ index, questionNumber });
const question = (questionNumber: number | null, index = 0) =>
  ({ scope: 'question', index, questionNumber }) as const;

describe('describeIssue — CA-1: invalid JSON', () => {
  it('reports the position given by JSON.parse', () => {
    expect(describeIssue({ kind: 'invalid_json', position: 812 })).toBe(
      'A resposta colada não é um JSON válido (erro na posição 812).',
    );
    expect(describeIssue({ kind: 'invalid_json', position: null })).toBe(
      'A resposta colada não é um JSON válido.',
    );
  });
});

describe('describeIssue — CA-2: missing fields with the path in Portuguese', () => {
  it.each<[ImportIssue, string]>([
    [
      { kind: 'missing_field', location: question(43, 2), field: 'answer_key' },
      'Questão 43: falta o gabarito',
    ],
    [{ kind: 'missing_field', location: { scope: 'paper' }, field: 'year' }, 'Prova: falta o ano'],
    [
      { kind: 'missing_field', location: { scope: 'root' }, field: 'questions' },
      'Falta a lista de questões',
    ],
    [
      { kind: 'missing_field', location: question(null, 2), field: 'statement' },
      'Questão na posição 3: falta o enunciado',
    ],
    [
      {
        kind: 'missing_field',
        location: { scope: 'skipped', index: 0, questionNumber: 49 },
        field: 'reason',
      },
      'Questão pulada 49: falta o motivo',
    ],
    [
      {
        kind: 'missing_field',
        location: { scope: 'skipped', index: 1, questionNumber: null },
        field: 'note',
      },
      'Questão pulada na posição 2: falta a observação',
    ],
    [
      { kind: 'invalid_field', location: { scope: 'paper' }, field: 'source_url' },
      'Prova: valor inválido para o link oficial (https)',
    ],
    [
      { kind: 'invalid_field', location: { scope: 'root' }, field: '' },
      'Valor inválido para o JSON',
    ],
    [
      { kind: 'invalid_field', location: question(41), field: '' },
      'Questão 41: valor inválido para o item inteiro',
    ],
    [
      { kind: 'invalid_field', location: question(41), field: 'mystery' },
      'Questão 41: valor inválido para o campo `mystery`',
    ],
    [{ kind: 'question_count_limit', min: 1, max: 200 }, 'O JSON precisa ter de 1 a 200 questões.'],
  ])('%j → %s', (issue, message) => {
    expect(describeIssue(issue)).toBe(message);
  });
});

describe('describeIssue — CA-3: unexpected keys', () => {
  it('cites the key with its location', () => {
    expect(
      describeIssue({ kind: 'unexpected_field', location: question(41), key: 'difficulty' }),
    ).toBe('Questão 41: campo não esperado `difficulty`');
    expect(
      describeIssue({ kind: 'unexpected_field', location: { scope: 'paper' }, key: 'booklet' }),
    ).toBe('Prova: campo não esperado `booklet`');
    expect(
      describeIssue({ kind: 'unexpected_field', location: { scope: 'root' }, key: 'extra' }),
    ).toBe('Campo não esperado `extra`');
  });
});

describe('describeIssue — CA-61: outdated mark', () => {
  it('names the missing reason of question 42', () => {
    expect(
      describeIssue({ kind: 'missing_field', location: question(42, 1), field: 'outdated.reason' }),
    ).toBe('Questão 42: falta o motivo da desatualização');
  });

  it.each([
    ['future_date', 'Questão 42: a data da desatualização está no futuro.'],
    ['date_too_old', 'Questão 42: a data da desatualização é anterior a 01/01/2000.'],
    ['reason_length', 'Questão 42: o motivo da desatualização deve ter de 1 a 500 caracteres.'],
    ['replaced_by_length', 'Questão 42: a norma que substitui deve ter de 1 a 200 caracteres.'],
  ] as const)('%s', (problem, message) => {
    expect(describeIssue({ kind: 'outdated_mark', problem, ...q(42, 1) })).toBe(message);
  });
});

describe('describeIssue — coherence messages (CA-4 to CA-9, CA-24)', () => {
  it.each<[ImportIssue, string]>([
    [
      { kind: 'response_too_large', maxBytes: 1_000_000 },
      'A resposta colada passa de 1 MB; divida a prova e tente de novo.',
    ],
    [
      { kind: 'response_too_large', maxBytes: 1_500 },
      'A resposta colada passa de 1500 bytes; divida a prova e tente de novo.',
    ],
    [
      { kind: 'options_shape', format: 'true_false', ...q(41) },
      'Questão 41: Certo/Errado não leva alternativas (`options` deve ser null).',
    ],
    [
      { kind: 'options_shape', format: 'multiple_choice', ...q(41) },
      'Questão 41: múltipla escolha precisa de 4 ou 5 alternativas, com letras em sequência a partir de A.',
    ],
    [
      { kind: 'answer_key_format', format: 'true_false', ...q(41) },
      'Questão 41: em Certo/Errado o gabarito é C ou E.',
    ],
    [
      { kind: 'answer_key_format', format: 'multiple_choice', ...q(41) },
      'Questão 41: o gabarito não é uma das letras das alternativas.',
    ],
    [{ kind: 'annulled_with_key', ...q(47) }, 'Questão 47: questão anulada não leva gabarito.'],
    [
      { kind: 'missing_key', ...q(43) },
      'Questão 43: falta o gabarito (só a questão anulada fica sem gabarito).',
    ],
    [{ kind: 'numbering_gap', missing: [45] }, 'A numeração tem lacuna: falta a questão 45.'],
    [
      { kind: 'numbering_gap', missing: [45, 46, 48] },
      'A numeração tem lacuna: faltam as questões 45, 46 e 48.',
    ],
    [
      { kind: 'numbering_repeated', repeated: [48] },
      'Número repetido entre questões e puladas: 48.',
    ],
    [{ kind: 'count_mismatch', expected: 10, found: 9 }, 'A prova tem 10 questões; o JSON tem 9.'],
    [
      { kind: 'unknown_topic', topicId: 'xyz', ...q(44) },
      'Questão 44: o assunto `xyz` não existe na taxonomia.',
    ],
    [
      { kind: 'general_topic', topicId: 'portugues', ...q(44) },
      'Questão 44: assunto geral fica fora do banco nesta versão; liste a questão em `skipped` com motivo `general_topic`.',
    ],
    [
      {
        kind: 'unknown_subtopic',
        topicId: 'banco_dados',
        name: 'sql',
        valid: ['SQL', 'Modelagem'],
        ...q(44),
      },
      'Questão 44: o subtópico "sql" não existe em `banco_dados`; use um destes: SQL; Modelagem.',
    ],
    [{ kind: 'repeated_topic', ...q(44) }, 'Questão 44: assunto repetido na mesma questão.'],
    [{ kind: 'topic_count', ...q(44) }, 'Questão 44: informe de 1 a 3 assuntos.'],
    [{ kind: 'unknown_exam_board' }, 'Prova: a banca informada não existe.'],
    [{ kind: 'unknown_exam' }, 'Prova: o concurso informado não existe.'],
    [
      { kind: 'exam_mismatch' },
      'Prova: a banca ou o ano do concurso vinculado diferem dos da prova.',
    ],
    [
      { kind: 'exam_requires_court' },
      'Prova: só prova de tribunal pode ser vinculada a um concurso.',
    ],
    [
      { kind: 'duplicate_in_batch', numbers: [41, 48] },
      'As questões 41 e 48 têm o mesmo conteúdo.',
    ],
    [
      { kind: 'generated_mismatch', field: 'format', ...q(null, 1) },
      'Questão na posição 2: o formato difere do pedido.',
    ],
    [
      { kind: 'generated_mismatch', field: 'topic', ...q(null, 1) },
      'Questão na posição 2: não traz o assunto pedido entre os seus assuntos.',
    ],
    [{ kind: 'generated_count', expected: 5, found: 4 }, 'Foram pedidas 5 questões; o JSON tem 4.'],
  ])('%j', (issue, message) => {
    expect(describeIssue(issue)).toBe(message);
  });
});

describe('describeIssues — CA-12: at most 20 lines, in the given order', () => {
  const issues: ImportIssue[] = Array.from({ length: 23 }, (_, index) => ({
    kind: 'missing_key',
    index,
    questionNumber: index + 1,
  }));

  it('shows the first 20 and counts the rest', () => {
    const { lines, hidden } = describeIssues(issues);
    expect(lines).toHaveLength(MAX_SHOWN_ISSUES);
    expect(lines[0]).toMatch(/^Questão 1:/);
    expect(lines[19]).toMatch(/^Questão 20:/);
    expect(hidden).toBe(3);
    expect(hiddenIssuesSummary(hidden)).toBe('e mais 3 problemas');
    expect(hiddenIssuesSummary(1)).toBe('e mais 1 problema');
  });

  it('hides nothing up to 20 issues', () => {
    expect(describeIssues(issues.slice(0, 20)).hidden).toBe(0);
  });
});

describe('describeWarning — CA-11', () => {
  it('describes each warning in Portuguese', () => {
    expect(
      describeWarning({ kind: 'possible_exam', examId: 'trt3', court: 'TRT-3', year: 2022 }),
    ).toBe('Vincular ao concurso TRT-3 2022?');
    expect(describeWarning({ kind: 'format_differs_from_board', ...q(41) })).toBe(
      'Questão 41: formato diferente do padrão da banca.',
    );
    expect(describeWarning({ kind: 'no_subtopic', ...q(41) })).toBe('Questão 41: sem subtópico.');
  });
});
