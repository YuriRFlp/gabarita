import { describe, expect, it } from 'vitest';
import {
  decideGeneratedReview,
  describeGeneratedRequestIssue,
  validateGeneratedRequest,
} from './generated-questions';
import type { GeneratedRequest, ImportContext } from './question-types';

const CTX: Pick<ImportContext, 'examBoards' | 'topics'> = {
  examBoards: [
    { id: 'cebraspe', defaultFormat: 'true_false' },
    { id: 'fcc', defaultFormat: 'multiple_choice' },
  ],
  topics: [
    { id: 'ia_ml', category: 'specific', subtopics: [{ id: 'sub-redes-neurais', name: 'Redes' }] },
    { id: 'portugues', category: 'general', subtopics: [] },
  ],
};

function request(overrides: Partial<GeneratedRequest> = {}): GeneratedRequest {
  return {
    topicId: 'ia_ml',
    subtopicId: null,
    examBoardId: 'cebraspe',
    format: 'true_false',
    quantity: 5,
    ...overrides,
  };
}

describe('validateGeneratedRequest — CA-23', () => {
  it('accepts a technical topic, any subtopic, a known board and 5 questions', () => {
    expect(validateGeneratedRequest(request(), CTX)).toEqual({ ok: true, value: request() });
  });

  it('accepts a subtopic of the chosen topic and the limits 1 and 10', () => {
    expect(validateGeneratedRequest(request({ subtopicId: 'sub-redes-neurais' }), CTX).ok).toBe(
      true,
    );
    expect(validateGeneratedRequest(request({ quantity: 1 }), CTX).ok).toBe(true);
    expect(validateGeneratedRequest(request({ quantity: 10 }), CTX).ok).toBe(true);
  });

  it.each([
    [{ topicId: 'inexistente' }, 'unknown_topic'],
    [{ topicId: 'portugues' }, 'general_topic'],
    [{ subtopicId: 'sub-de-outro-assunto' }, 'unknown_subtopic'],
    [{ examBoardId: 'banca_x' }, 'unknown_exam_board'],
    [{ quantity: 0 }, 'quantity_range'],
    [{ quantity: 11 }, 'quantity_range'],
    [{ quantity: 2.5 }, 'quantity_range'],
  ] as const)('rejects %o with %s', (overrides, issue) => {
    expect(validateGeneratedRequest(request(overrides), CTX)).toEqual({
      ok: false,
      issues: [issue],
    });
  });

  it('describes each problem in Portuguese', () => {
    expect(describeGeneratedRequestIssue('general_topic')).toBe(
      'Assuntos gerais ficam para uma versão futura.',
    );
    expect(describeGeneratedRequestIssue('quantity_range')).toBe('Peça de 1 a 10 questões.');
  });
});

describe('decideGeneratedReview — CA-27', () => {
  it.each(['ai_manual', 'ai_api'] as const)('allows an unreviewed %s question', (source) => {
    expect(decideGeneratedReview({ source, reviewedAt: null })).toEqual({ ok: true });
  });

  it.each(['past_paper', 'official', 'user'] as const)('refuses a %s question', (source) => {
    expect(decideGeneratedReview({ source, reviewedAt: null })).toEqual({
      ok: false,
      error: 'not_generated',
    });
  });

  it('refuses a question already reviewed', () => {
    expect(
      decideGeneratedReview({ source: 'ai_manual', reviewedAt: new Date('2026-11-29T12:00:00Z') }),
    ).toEqual({ ok: false, error: 'already_reviewed' });
  });
});
