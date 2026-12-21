import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readAIMode } from '@/modules/ai';
import type { DbClient } from '@/shared/supabase';
import { getCorrectionTutorHref, type CorrectionAnswer } from './get-correction-tutor-href';
import { tutorHref } from './routes';

vi.mock('@/modules/ai', () => ({ readAIMode: vi.fn() }));

const client = {} as DbClient;
const answer: CorrectionAnswer = {
  id: 'question-1',
  result: 'wrong',
  confidence: 'certain',
  annulled: false,
  outdated: false,
  preliminaryKey: false,
};

describe('getCorrectionTutorHref', () => {
  beforeEach(() => {
    vi.mocked(readAIMode).mockResolvedValue({ ok: true, value: 'manual' });
  });

  it.each<[string, Partial<CorrectionAnswer>]>([
    ['wrong', {}],
    ['blank', { result: 'blank', confidence: null }],
    ['right by guess', { result: 'correct', confidence: 'guess' }],
    ['right with doubt', { result: 'correct', confidence: 'doubt' }],
  ])('links a %s answer to the tutor (CA-22)', async (_, change) => {
    const href = await getCorrectionTutorHref(client, 'user', { ...answer, ...change });
    expect(href).toBe(tutorHref('question-1'));
  });

  it.each<[string, Partial<CorrectionAnswer>]>([
    ['right and certain', { result: 'correct' }],
    ['annulled', { annulled: true }],
    ['outdated', { outdated: true }],
    ['preliminary key', { preliminaryKey: true }],
  ])('has no link when %s (CA-22)', async (_, change) => {
    const href = await getCorrectionTutorHref(client, 'user', { ...answer, ...change });
    expect(href).toBeUndefined();
  });

  it.each(['off', 'api'] as const)('has no link in %s mode (CA-13)', async (mode) => {
    vi.mocked(readAIMode).mockResolvedValue({ ok: true, value: mode });
    expect(await getCorrectionTutorHref(client, 'user', answer)).toBeUndefined();
  });

  it('has no link when the mode cannot be read', async () => {
    vi.mocked(readAIMode).mockResolvedValue({ ok: false, error: 'load_failed' });
    expect(await getCorrectionTutorHref(client, 'user', answer)).toBeUndefined();
  });
});
