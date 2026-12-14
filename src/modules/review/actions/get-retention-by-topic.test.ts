import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import { getRetentionByTopic } from './get-retention-by-topic';

const FAILURE = { ok: false, error: 'load_failed' };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('getRetentionByTopic — readRetentionCards fails', () => {
  const read = (client: Parameters<typeof getRetentionByTopic>[0]) =>
    getRetentionByTopic(client, 'user', new Date('2026-12-15T12:00:00Z'));

  it('answers load_failed when the query returns an error', async () => {
    const { client } = createFakeTablesClient({
      results: { 'cards:select': { data: null, error: { message: 'connection reset' } } },
    });

    expect(await read(client)).toEqual(FAILURE);
  });

  it('answers load_failed when the query rejects', async () => {
    const { client } = createFakeTablesClient({ throwOn: ['cards:select'] });

    expect(await read(client)).toEqual(FAILURE);
  });

  it('answers load_failed for a card with an unknown state', async () => {
    const { client } = createFakeTablesClient({
      results: { 'cards:select': { data: [{ id: 'c', state: 9 }], error: null } },
    });

    expect(await read(client)).toEqual(FAILURE);
  });
});
