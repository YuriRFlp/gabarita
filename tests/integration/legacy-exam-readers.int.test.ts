import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readReferenceCatalog } from '@/modules/questions/data/reference-catalog';
import { readActiveExamOptions } from '@/modules/settings/data/settings-repository';
import { readExamCatalog } from '@/modules/topics/data/exam-weights-repository';
import { readPriorityInputsSource } from '@/modules/topics/data/priority-inputs-repository';
import { readTopicMapSource } from '@/modules/topics/data/topics-repository';
import { computeTopicPriority } from '@/modules/topics/domain';
import type { DbClient } from '@/shared/supabase';
import { openLoadTarget } from '../../scripts/question-bank/load-target.ts';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';

// The year matters: the question loader only compares the court of exams of the same year.
const CATALOG_ONLY_EXAMS = [
  { id: 'ca14_expected', status: 'expected', year: null, active: true },
  { id: 'ca14_authorized', status: 'authorized', year: 2026, active: true },
] as const;
const CATALOG_ONLY_IDS: string[] = CATALOG_ONLY_EXAMS.map((exam) => exam.id);
const LEGACY_EXAMS = 14;

const admin = createAdminClient();
let user: TestUser;
let client: DbClient;

async function removeCatalogOnlyExams() {
  const { error } = await admin.from('exams').delete().in('id', CATALOG_ONLY_IDS);
  if (error) throw error;
}

beforeAll(async () => {
  user = await createUser(admin);
  client = await signInAs(user);
  await removeCatalogOnlyExams();
  const { error } = await admin.from('exams').insert([...CATALOG_ONLY_EXAMS]);
  if (error) throw error;
});

afterAll(async () => {
  await removeCatalogOnlyExams();
  await deleteUser(admin, user.id);
});

function idsOf(
  result: { ok: true; value: ReadonlyArray<{ id: string }> } | { ok: false },
): string[] {
  if (!result.ok) throw new Error('the reader failed');
  return result.value.map((exam) => exam.id);
}

describe('SPEC-008 CA-14 — exams without the legacy matrix, board or court', () => {
  it('are visible to the signed-in user in the table itself', async () => {
    const { data } = await client.from('exams').select('id').in('id', CATALOG_ONLY_IDS);

    expect(data).toHaveLength(CATALOG_ONLY_IDS.length);
  });

  it.each([
    [
      'topic map',
      async () => {
        const result = await readTopicMapSource(client, user.id);
        return result.ok ? { ok: true as const, value: result.value.exams } : result;
      },
    ],
    [
      'priority inputs',
      async () => {
        const result = await readPriorityInputsSource(client, user.id);
        return result.ok ? { ok: true as const, value: result.value.exams } : result;
      },
    ],
    ['exam weights', () => readExamCatalog(client)],
    ['target exam options', () => readActiveExamOptions(client)],
    [
      'question reference catalog',
      async () => {
        const result = await readReferenceCatalog(client);
        return result.ok ? { ok: true as const, value: result.value.exams } : result;
      },
    ],
    [
      'question loader catalog',
      async () => {
        const target = await openLoadTarget({ kind: 'local', readOnly: true });
        try {
          return { ok: true as const, value: (await target.readCatalog()).exams };
        } finally {
          await target.close();
        }
      },
    ],
  ])('stay out of the %s, which keeps the 14 exams', async (_reader, read) => {
    const ids = idsOf(await read());

    expect(ids).toHaveLength(LEGACY_EXAMS);
    expect(ids.filter((id) => CATALOG_ONLY_IDS.includes(id))).toEqual([]);
  });

  it('leave the priority of the 38 topics equal to v_topic_priority', async () => {
    const source = await readTopicMapSource(client, user.id);
    if (!source.ok) throw new Error('the reader failed');
    const { data } = await client.from('v_topic_priority').select('topic_id, priority');
    const fromView = new Map((data ?? []).map((row) => [row.topic_id, row.priority]));

    expect(source.value.topics).toHaveLength(38);
    for (const topic of source.value.topics) {
      const { priority } = computeTopicPriority(
        topic.id,
        source.value.exams,
        source.value.incidences,
      );
      // The view rounds to thousandths.
      expect(Math.abs(priority - (fromView.get(topic.id) ?? NaN)), topic.id).toBeLessThan(0.00051);
    }
  });
});
