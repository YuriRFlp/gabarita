import { describe, expect, it } from 'vitest';
import { parseGeneratedRequestForm } from './generated-request-schema';

const SUBTOPIC = '0b9f7a4e-39a5-4d6f-8c5e-4f3f0f6f5a11';

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const VALID = {
  topicId: 'ia_ml',
  subtopicId: '',
  examBoardId: 'cebraspe',
  format: 'true_false',
  quantity: '5',
};

describe('parseGeneratedRequestForm', () => {
  it('accepts the form with "Qualquer" subtopic', () => {
    expect(parseGeneratedRequestForm(form(VALID))).toEqual({
      ok: true,
      value: {
        topicId: 'ia_ml',
        subtopicId: null,
        examBoardId: 'cebraspe',
        format: 'true_false',
        quantity: 5,
      },
    });
  });

  it('defaults an empty quantity to 5', () => {
    const parsed = parseGeneratedRequestForm(form({ ...VALID, quantity: '' }));

    expect(parsed.ok && parsed.value.quantity).toBe(5);
  });

  it('accepts a subtopic id and the limits 1 and 10 of the quantity', () => {
    expect(
      parseGeneratedRequestForm(form({ ...VALID, subtopicId: SUBTOPIC, quantity: '1' })).ok,
    ).toBe(true);
    expect(parseGeneratedRequestForm(form({ ...VALID, quantity: '10' })).ok).toBe(true);
  });

  it('rejects quantities 0 and 11, with the message in Portuguese', () => {
    for (const quantity of ['0', '11']) {
      expect(parseGeneratedRequestForm(form({ ...VALID, quantity }))).toEqual({
        ok: false,
        fieldErrors: { quantity: 'Peça de 1 a 10 questões.' },
      });
    }
  });

  it('rejects an unknown format, a missing topic and a subtopic that is not an id', () => {
    const parsed = parseGeneratedRequestForm(
      form({ ...VALID, format: 'essay', topicId: '', subtopicId: 'SQL' }),
    );

    expect(parsed).toMatchObject({
      ok: false,
      fieldErrors: {
        format: 'Escolha o formato: múltipla escolha ou Certo/Errado.',
        topicId: 'Escolha um assunto da lista.',
        subtopicId: expect.stringContaining('subtópico'),
      },
    });
  });
});
