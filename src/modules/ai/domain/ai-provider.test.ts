import { describe, expect, it } from 'vitest';
import { resolveAIMode } from './ai-provider';

describe('resolveAIMode', () => {
  it('falls back to manual when the user has no settings row', () => {
    expect(resolveAIMode(null)).toBe('manual');
  });

  it.each(['off', 'manual', 'api'] as const)('keeps the stored mode %s', (mode) => {
    expect(resolveAIMode(mode)).toBe(mode);
  });
});
