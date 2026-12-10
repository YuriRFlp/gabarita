import { describe, expect, it } from 'vitest';
import type { AIRequest } from '@/modules/ai';
import { expectedCountOf, generatedRequestOf, isImportRequestType } from './import-analysis';

function request(reference: AIRequest['reference']): AIRequest {
  return {
    id: 'r1',
    type: 'questions',
    mode: 'manual',
    status: 'awaiting_response',
    prompt: 'p',
    rawResponse: null,
    reference,
    createdAt: new Date(),
    importedAt: null,
  };
}

describe('isImportRequestType', () => {
  it('accepts the two import types and nothing else', () => {
    expect(isImportRequestType('paper_extraction')).toBe(true);
    expect(isImportRequestType('questions')).toBe(true);
    expect(isImportRequestType('essay_grading')).toBe(false);
  });
});

describe('expectedCountOf', () => {
  it('reads the count stored with the pasted response', () => {
    expect(expectedCountOf(request({ expected_count: 10 }))).toBe(10);
  });

  it('is null when it was not informed or is out of range', () => {
    expect(expectedCountOf(request({}))).toBeNull();
    expect(expectedCountOf(request({ expected_count: 0 }))).toBeNull();
    expect(expectedCountOf(request({ expected_count: 201 }))).toBeNull();
    expect(expectedCountOf(request({ expected_count: null }))).toBeNull();
  });
});

describe('generatedRequestOf', () => {
  const stored = {
    topic_id: 'ia_ml',
    subtopic_id: null,
    exam_board_id: 'cebraspe',
    format: 'true_false',
    quantity: 5,
  };

  it('rebuilds the generation request kept in the reference (CA-23)', () => {
    expect(generatedRequestOf(request(stored))).toEqual({
      topicId: 'ia_ml',
      subtopicId: null,
      examBoardId: 'cebraspe',
      format: 'true_false',
      quantity: 5,
    });
  });

  it('is null when the reference is malformed', () => {
    expect(generatedRequestOf(request({ ...stored, format: 'essay' }))).toBeNull();
    expect(generatedRequestOf(request({}))).toBeNull();
  });
});
