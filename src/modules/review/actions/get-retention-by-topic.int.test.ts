import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getTopicDetail, getTopicMap } from '@/modules/topics';
import type { DbClient } from '@/shared/supabase';
import { createAnswers, createQuestion, deleteQuestion } from '#factories/answers';
import { createCard } from '#factories/cards';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { getRetentionByTopic } from './get-retention-by-topic';

const admin = createAdminClient();
const questions: string[] = [];
let user: TestUser;
let client: DbClient;

beforeAll(async () => {
  user = await createUser(admin);
  client = await signInAs(user);
});

afterAll(async () => {
  for (const id of questions) await deleteQuestion(admin, id);
  await deleteUser(admin, user.id);
});

describe('CA-25 — average retention in the mastery', () => {
  it('counts a reviewed card in each topic of its question and a concept card in its subtopic', async () => {
    const now = new Date();
    const id = await createQuestion(admin, ['banco_dados', 'redes']);
    questions.push(id);
    await createAnswers(admin, user.id, id, [{ correct: true, confidence: 'certain' }]);
    await createCard(admin, user.id, {
      question_id: id,
      stability: 10,
      last_review: now.toISOString(),
    });
    const subtopic = await admin
      .from('subtopics')
      .select('id')
      .eq('topic_id', 'pdpj_stack')
      .limit(1)
      .single();
    if (subtopic.error) throw subtopic.error;
    await createCard(admin, user.id, {
      subtopic_id: subtopic.data.id,
      stability: 10,
      last_review: now.toISOString(),
    });

    const retention = await getRetentionByTopic(client, user.id, now);

    expect(retention.ok && [...retention.value.keys()].sort()).toEqual([
      'banco_dados',
      'pdpj_stack',
      'redes',
    ]);
    expect(retention.ok && retention.value.get('redes')).toBeCloseTo(1, 6);

    const detail = await getTopicDetail(client, user.id, 'redes', now);
    expect(detail.ok && detail.value?.entry.mastery).toMatchObject({
      kind: 'measured',
      firmCorrectRate: 1,
      averageRetention: expect.closeTo(1, 6),
    });
    const map = await getTopicMap(
      client,
      user.id,
      { view: 'list', category: 'all', profile: 'all', sort: 'urgency' },
      now,
    );
    const entry = map.ok && map.value.entries.find((one) => one.topic.id === 'banco_dados');
    expect(entry && entry.mastery).toMatchObject({ averageRetention: expect.closeTo(1, 6) });
  });
});
