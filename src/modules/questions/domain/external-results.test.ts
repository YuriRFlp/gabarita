import { describe, expect, it } from 'vitest';
import {
  describeExternalResultIssues,
  externalFirmCorrect,
  validateExternalResult,
  type ExternalResultInput,
} from './external-results';

// 21/11/2026 02:30 UTC is 20/11 at 23h30 in Brasília.
const NOW = new Date('2026-11-21T02:30:00Z');
const CTX = {
  topics: [
    { id: 'banco_dados', category: 'specific' as const },
    { id: 'portugues', category: 'general' as const },
  ],
  examBoardIds: ['fcc', 'cebraspe'],
};

const E1: ExternalResultInput = {
  topicId: 'banco_dados',
  examBoardId: 'fcc',
  platform: 'Plataforma X',
  questionCount: 20,
  correctCount: 15,
  guessedCorrectCount: 3,
  answeredOn: '2026-11-20',
};

function issues(change: Partial<ExternalResultInput>): string[] {
  const result = validateExternalResult({ ...E1, ...change }, CTX, NOW);
  return result.ok ? [] : result.issues.map((issue) => issue.kind);
}

describe('validateExternalResult — CA-54', () => {
  it('accepts E1', () => {
    expect(validateExternalResult(E1, CTX, NOW)).toEqual({ ok: true, value: E1 });
  });

  it('accepts 0 correct answers, correct = count and guessed = correct', () => {
    expect(issues({ correctCount: 0, guessedCorrectCount: 0 })).toEqual([]);
    expect(issues({ correctCount: 20, guessedCorrectCount: 20 })).toEqual([]);
  });

  it('rejects a count of 0 or above 500', () => {
    expect(issues({ questionCount: 0, correctCount: 0, guessedCorrectCount: 0 })).toEqual([
      'question_count_range',
    ]);
    expect(issues({ questionCount: 501 })).toEqual(['question_count_range']);
  });

  it('rejects more correct answers than questions and more guesses than correct answers', () => {
    expect(issues({ correctCount: 21 })).toEqual(['correct_exceeds_count']);
    expect(issues({ guessedCorrectCount: 16 })).toEqual(['guessed_exceeds_correct']);
  });

  it('rejects negative counts', () => {
    const result = validateExternalResult(
      { ...E1, correctCount: -1, guessedCorrectCount: -1 },
      CTX,
      NOW,
    );
    expect(result.ok ? [] : result.issues).toEqual([
      { kind: 'negative_count', field: 'correctCount' },
      { kind: 'negative_count', field: 'guessedCorrectCount' },
    ]);
  });

  it('judges the future in America/Sao_Paulo: 20/11 accepted and 21/11 rejected at 23h30', () => {
    expect(issues({ answeredOn: '2026-11-20' })).toEqual([]);
    expect(issues({ answeredOn: '2026-11-21' })).toEqual(['future_date']);
  });

  it('rejects a date before 01/01/2000', () => {
    expect(issues({ answeredOn: '1999-12-31' })).toEqual(['date_too_old']);
    expect(issues({ answeredOn: '2000-01-01' })).toEqual([]);
  });

  it('rejects an unknown topic, a general topic and an unknown board', () => {
    expect(issues({ topicId: 'inexistente' })).toEqual(['unknown_topic']);
    expect(issues({ topicId: 'portugues' })).toEqual(['general_topic']);
    expect(issues({ examBoardId: 'banca_x' })).toEqual(['unknown_exam_board']);
  });

  it('accepts a board not informed and trims the platform, empty becoming null', () => {
    const result = validateExternalResult({ ...E1, examBoardId: null, platform: '   ' }, CTX, NOW);
    expect(result).toEqual({ ok: true, value: { ...E1, examBoardId: null, platform: null } });
    const trimmed = validateExternalResult({ ...E1, platform: '  Plataforma Y ' }, CTX, NOW);
    expect(trimmed.ok && trimmed.value.platform).toBe('Plataforma Y');
  });

  it('accepts a platform of 80 characters and rejects 81', () => {
    expect(issues({ platform: 'p'.repeat(80) })).toEqual([]);
    expect(issues({ platform: 'p'.repeat(81) })).toEqual(['platform_too_long']);
  });

  it('gives one Portuguese message per field', () => {
    const result = validateExternalResult(
      {
        ...E1,
        topicId: 'portugues',
        correctCount: 21,
        guessedCorrectCount: 22,
        answeredOn: '2026-11-21',
      },
      CTX,
      NOW,
    );
    expect(result.ok ? {} : describeExternalResultIssues(result.issues)).toEqual({
      topicId: 'Assuntos gerais ficam para uma versão futura.',
      correctCount: 'Os acertos não podem passar da quantidade.',
      guessedCorrectCount: 'Os acertos no chute não podem passar dos acertos.',
      answeredOn: 'A data não pode estar no futuro.',
    });
  });

  it('describes every remaining issue kind', () => {
    expect(
      describeExternalResultIssues([
        { kind: 'unknown_topic' },
        { kind: 'unknown_exam_board' },
        { kind: 'platform_too_long' },
        { kind: 'question_count_range' },
        { kind: 'negative_count', field: 'correctCount' },
        { kind: 'date_too_old' },
      ]),
    ).toEqual({
      topicId: 'Escolha um assunto da lista.',
      examBoardId: 'Escolha uma banca da lista.',
      platform: 'A plataforma tem no máximo 80 caracteres.',
      questionCount: 'Informe de 1 a 500 questões.',
      correctCount: 'O número não pode ser negativo.',
      answeredOn: 'A data não pode ser anterior a 01/01/2000.',
    });
  });
});

describe('externalFirmCorrect — CA-56 (domain side)', () => {
  it('is correct minus guessed correct', () => {
    expect(externalFirmCorrect(E1)).toBe(12);
  });
});
