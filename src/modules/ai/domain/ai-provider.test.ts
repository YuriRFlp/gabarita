import { describe, expect, it } from 'vitest';
import { AI_REQUEST_TYPES, resolveAIMode } from './ai-provider';

describe('resolveAIMode', () => {
  it('falls back to manual when the user has no settings row', () => {
    expect(resolveAIMode(null)).toBe('manual');
  });

  it.each(['off', 'manual', 'api'] as const)('keeps the stored mode %s', (mode) => {
    expect(resolveAIMode(mode)).toBe(mode);
  });
});

describe('AI_REQUEST_TYPES', () => {
  it('has the error tutor type (SPEC-018)', () => {
    expect(AI_REQUEST_TYPES).toContain('error_tutoring');
  });
});
