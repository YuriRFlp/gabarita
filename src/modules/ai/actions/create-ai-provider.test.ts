import { describe, expect, it, vi } from 'vitest';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import { createAIProvider } from './create-ai-provider';

const INPUT = { type: 'questions', prompt: 'Prompt fictício', reference: {} } as const;

describe('createAIProvider', () => {
  it('reports the mode it was built for', () => {
    const { client } = createFakeTablesClient();

    expect(createAIProvider(client, 'manual').mode).toBe('manual');
    expect(createAIProvider(client, 'off').mode).toBe('off');
    expect(createAIProvider(client, 'api').mode).toBe('api');
  });

  it('refuses in off mode without touching the database', async () => {
    const { client, writes } = createFakeTablesClient();

    expect(await createAIProvider(client, 'off').start(INPUT)).toEqual({
      ok: false,
      error: 'ai_off',
    });
    expect(writes).toEqual({});
  });

  it('answers "not available" for the api mode', async () => {
    const { client } = createFakeTablesClient();

    expect(await createAIProvider(client, 'api').start(INPUT)).toEqual({
      ok: false,
      error: 'api_not_available',
    });
  });

  it('answers write_failed when the request cannot be stored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { client } = createFakeTablesClient({ throwOn: ['ai_requests:select'] });

    expect(await createAIProvider(client, 'manual').start(INPUT)).toEqual({
      ok: false,
      error: 'write_failed',
    });
  });
});
