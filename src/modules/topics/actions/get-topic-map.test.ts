import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeTopicsClient } from '#factories/fake-topics-client';
import type { TopicMapQuery } from '../domain';
import { getTopicDetail, getTopicMap } from './get-topic-map';

const QUERY: TopicMapQuery = { view: 'list', category: 'all', profile: 'all', sort: 'urgency' };
const FAILURE = { ok: false, error: 'load_failed' };
const CARDS_ERROR = { cards: { data: null, error: { message: 'connection reset' } } };

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('topic map readers — the retention cannot be read (SPEC-023)', () => {
  it('load when every query answers', async () => {
    const result = await getTopicMap(createFakeTopicsClient(), 'user', QUERY);

    expect(result.ok).toBe(true);
  });

  it('fail the map instead of showing a mastery without retention', async () => {
    const client = createFakeTopicsClient({ results: CARDS_ERROR });

    expect(await getTopicMap(client, 'user', QUERY)).toEqual(FAILURE);
  });

  it('fail the topic detail too', async () => {
    const client = createFakeTopicsClient({ results: CARDS_ERROR });

    expect(await getTopicDetail(client, 'user', 'redes')).toEqual(FAILURE);
  });
});
