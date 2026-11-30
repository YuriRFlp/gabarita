import { describe, expect, it } from 'vitest';
import { deleteExternalResultFormSchema, parseExternalResultForm } from './external-result-schema';

const E1_FORM = {
  topicId: 'banco_dados',
  examBoardId: 'fcc',
  platform: '  Plataforma X ',
  questionCount: '20',
  correctCount: '15',
  guessedCorrectCount: '3',
  answeredOn: '2026-11-20',
};

describe('parseExternalResultForm — CA-54 (shape)', () => {
  it('reads E1 with numbers coerced and the platform trimmed', () => {
    expect(parseExternalResultForm(E1_FORM)).toEqual({
      ok: true,
      value: {
        topicId: 'banco_dados',
        examBoardId: 'fcc',
        platform: 'Plataforma X',
        questionCount: 20,
        correctCount: 15,
        guessedCorrectCount: 3,
        answeredOn: '2026-11-20',
      },
    });
  });

  it('turns an empty board into null ("Não informada") and an empty platform into null', () => {
    const result = parseExternalResultForm({ ...E1_FORM, examBoardId: '', platform: '   ' });
    expect(result.ok && result.value).toMatchObject({ examBoardId: null, platform: null });
  });

  it('treats absent board and platform fields as not informed', () => {
    const result = parseExternalResultForm({ ...E1_FORM, examBoardId: null, platform: undefined });
    expect(result.ok && result.value).toMatchObject({ examBoardId: null, platform: null });
  });

  it('reads empty guessed correct answers as 0', () => {
    expect(parseExternalResultForm({ ...E1_FORM, guessedCorrectCount: '' })).toMatchObject({
      ok: true,
      value: { guessedCorrectCount: 0 },
    });
    expect(parseExternalResultForm({ ...E1_FORM, guessedCorrectCount: null })).toMatchObject({
      ok: true,
      value: { guessedCorrectCount: 0 },
    });
  });

  it('gives one Portuguese message per invalid field', () => {
    const result = parseExternalResultForm({
      topicId: '',
      examBoardId: 'fcc',
      platform: 'p'.repeat(81),
      questionCount: '0',
      correctCount: '-1',
      guessedCorrectCount: 'x',
      answeredOn: '20/11/2026',
    });
    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        topicId: 'Escolha um assunto da lista.',
        platform: 'A plataforma tem no máximo 80 caracteres.',
        questionCount: 'Informe de 1 a 500 questões.',
        correctCount: 'Informe os acertos, de 0 a 500.',
        guessedCorrectCount: 'Informe os acertos no chute, de 0 a 500.',
        answeredOn: 'Informe a data em que as questões foram resolvidas.',
      },
    });
  });

  it('rejects a board id that is too long and a count above 500', () => {
    const result = parseExternalResultForm({
      ...E1_FORM,
      examBoardId: 'b'.repeat(31),
      questionCount: '501',
    });
    expect(result.ok ? {} : result.fieldErrors).toEqual({
      examBoardId: 'Escolha uma banca da lista.',
      questionCount: 'Informe de 1 a 500 questões.',
    });
  });
});

describe('deleteExternalResultFormSchema — CA-60', () => {
  it('accepts a uuid and rejects anything else', () => {
    expect(
      deleteExternalResultFormSchema.safeParse({ id: '8a3c0e1e-0000-4000-8000-000000000001' })
        .success,
    ).toBe(true);
    expect(deleteExternalResultFormSchema.safeParse({ id: '42' }).success).toBe(false);
  });
});
