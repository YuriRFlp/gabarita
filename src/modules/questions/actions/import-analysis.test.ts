import { describe, expect, it } from 'vitest';
import type { AIRequest } from '@/modules/ai';
import { expectedCountOf } from './import-analysis';

function request(reference: AIRequest['reference']): AIRequest {
  return {
    id: 'r1',
    type: 'paper_extraction',
    mode: 'manual',
    status: 'awaiting_response',
    prompt: 'p',
    rawResponse: null,
    reference,
    createdAt: new Date(),
    importedAt: null,
  };
}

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
