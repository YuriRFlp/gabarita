import { describe, expect, it } from 'vitest';
import {
  answerFormSchema,
  describeAnswerFormError,
  describePracticeQueryWarning,
  parsePracticeQuery,
  toPracticeResponse,
} from './practice-query-schema';

const CTX = {
  topics: [
    { id: 'banco_dados', category: 'specific' as const },
    { id: 'portugues', category: 'general' as const },
  ],
  examBoardIds: ['fcc', 'cebraspe', 'vunesp'],
  now: new Date('2026-11-20T18:00:00Z'),
};
const ANSWER_ID = '8a3c0e1e-0000-4000-8000-000000000001';

describe('parsePracticeQuery — CA-39', () => {
  it('reads topic, repeated or comma separated boards, layer, year and answer', () => {
    expect(
      parsePracticeQuery(
        {
          topic: 'banco_dados',
          board: ['fcc,cebraspe', 'fcc'],
          layer: 'all_agencies',
          since: '2021',
          answer: ANSWER_ID,
        },
        CTX,
      ),
    ).toEqual({
      topicId: 'banco_dados',
      examBoardIds: ['fcc', 'cebraspe'],
      layer: 'all_agencies',
      sinceYear: 2021,
      answerId: ANSWER_ID,
      warnings: [],
    });
  });

  it('shows the topic choice when the topic is absent', () => {
    expect(parsePracticeQuery({}, CTX)).toEqual({
      topicId: undefined,
      examBoardIds: undefined,
      layer: undefined,
      sinceYear: undefined,
      answerId: undefined,
      warnings: [],
    });
  });

  it('ignores an unknown topic with a warning', () => {
    const query = parsePracticeQuery({ topic: 'inexistente' }, CTX);
    expect(query.topicId).toBeUndefined();
    expect(query.warnings).toEqual(['unknown_topic']);
  });

  it('ignores a general topic with its own warning', () => {
    const query = parsePracticeQuery({ topic: 'portugues' }, CTX);
    expect(query.topicId).toBeUndefined();
    expect(query.warnings).toEqual(['general_topic']);
    expect(describePracticeQueryWarning('general_topic')).toBe(
      'Assuntos gerais ficam para uma versão futura.',
    );
  });

  it('drops unknown boards with a warning and keeps the known ones', () => {
    const query = parsePracticeQuery({ topic: 'banco_dados', board: 'fcc,banca_x' }, CTX);
    expect(query.examBoardIds).toEqual(['fcc']);
    expect(query.warnings).toEqual(['unknown_exam_board']);
  });

  it('ignores an unknown layer with a warning', () => {
    const query = parsePracticeQuery({ topic: 'banco_dados', layer: 'everything' }, CTX);
    expect(query.layer).toBeUndefined();
    expect(query.warnings).toEqual(['unknown_layer']);
  });

  it.each(['1999', '2027', 'abc', '2021.5'])('ignores the year %s with a warning', (since) => {
    const query = parsePracticeQuery({ topic: 'banco_dados', since }, CTX);
    expect(query.sinceYear).toBeUndefined();
    expect(query.warnings).toEqual(['invalid_since']);
  });

  it('accepts 2000 and the current year as limits, and ignores empty values silently', () => {
    expect(parsePracticeQuery({ since: '2000' }, CTX).sinceYear).toBe(2000);
    expect(parsePracticeQuery({ since: '2026' }, CTX).sinceYear).toBe(2026);
    expect(
      parsePracticeQuery({ since: '', layer: '', board: '', topic: '' }, CTX).warnings,
    ).toEqual([]);
  });

  it('ignores an answer id that is not a uuid', () => {
    expect(parsePracticeQuery({ answer: '42' }, CTX).answerId).toBeUndefined();
  });

  it('has a Portuguese message for every warning', () => {
    for (const warning of [
      'unknown_topic',
      'unknown_exam_board',
      'unknown_layer',
      'invalid_since',
    ] as const) {
      expect(describePracticeQueryWarning(warning)).toMatch(/\.$/);
    }
  });
});

describe('answerFormSchema and toPracticeResponse — CA-33, CA-34', () => {
  const form = {
    questionId: ANSWER_ID,
    intent: 'answer',
    answer: 'B',
    confidence: 'certain',
    shownAt: '2026-11-20T18:00:00.000Z',
    topic: 'banco_dados',
  };

  it('accepts an answer with confidence', () => {
    const parsed = answerFormSchema.parse(form);
    expect(toPracticeResponse(parsed)).toEqual({
      ok: true,
      value: { kind: 'answer', answer: 'B', confidence: 'certain' },
    });
  });

  it('refuses an answer without confidence ("Escolha a confiança")', () => {
    const parsed = answerFormSchema.parse({ ...form, confidence: undefined });
    expect(toPracticeResponse(parsed)).toEqual({ ok: false, error: 'missing_confidence' });
    expect(describeAnswerFormError('missing_confidence')).toBe('Escolha a confiança');
  });

  it('refuses an answer without a letter', () => {
    const parsed = answerFormSchema.parse({ ...form, answer: undefined });
    expect(toPracticeResponse(parsed)).toEqual({ ok: false, error: 'missing_answer' });
    expect(describeAnswerFormError('missing_answer')).toBe('Escolha uma alternativa.');
  });

  it('accepts a blank without answer nor confidence', () => {
    const parsed = answerFormSchema.parse({
      ...form,
      intent: 'blank',
      answer: undefined,
      confidence: undefined,
    });
    expect(toPracticeResponse(parsed)).toEqual({ ok: true, value: { kind: 'blank' } });
  });

  it('rejects an unknown letter, confidence or intent and a shownAt that is not ISO', () => {
    expect(answerFormSchema.safeParse({ ...form, answer: 'F' }).success).toBe(false);
    expect(answerFormSchema.safeParse({ ...form, confidence: 'sure' }).success).toBe(false);
    expect(answerFormSchema.safeParse({ ...form, intent: 'skip' }).success).toBe(false);
    expect(answerFormSchema.safeParse({ ...form, shownAt: 'ontem' }).success).toBe(false);
  });
});
