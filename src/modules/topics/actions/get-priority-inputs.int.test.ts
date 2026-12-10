import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { S1_UNITS, clearExamWeightsFor, writeExamWeightsFor } from '#factories/exam-weights';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { getPriorityInputs } from './get-priority-inputs';

const admin = createAdminClient();
let userA: TestUser;
let userB: TestUser;
let clientA: DbClient;
let clientB: DbClient;

beforeAll(async () => {
  userA = await createUser(admin);
  userB = await createUser(admin);
  clientA = await signInAs(userA);
  clientB = await signInAs(userB);
});

afterAll(async () => {
  await clearExamWeightsFor(admin, userA.id);
  await deleteUser(admin, userA.id);
  await deleteUser(admin, userB.id);
});

beforeEach(async () => {
  await clearExamWeightsFor(admin, userA.id);
});

async function inputsOf(client: DbClient, userId: string) {
  const result = await getPriorityInputs(client, userId);
  if (!result.ok) throw new Error('getPriorityInputs failed');
  return result.value;
}

describe('getPriorityInputs with the seed', () => {
  it('reads the 38 topics with the practice filters of the taxonomy (CA-48 as read by the app)', async () => {
    const inputs = await inputsOf(clientA, userA.id);

    expect(inputs.topics).toHaveLength(38);
    expect(
      inputs.topics
        .filter((topic) => topic.courtOnly)
        .map((topic) => topic.id)
        .sort(),
    ).toEqual([
      'cnj_normativos',
      'contratacoes_ti',
      'legislacao_mg',
      'legislacao_tribunal',
      'pdpj_stack',
    ]);
    expect(
      inputs.topics
        .filter((topic) => topic.recencyWindowYears !== null)
        .map((topic) => [topic.id, topic.recencyWindowYears])
        .sort(),
    ).toEqual(
      [
        'cnj_normativos',
        'devops_cicd',
        'ia_ml',
        'licitacoes',
        'lgpd',
        'nuvem_virtualizacao',
        'seg_aplicacoes',
      ]
        .sort()
        .map((id) => [id, 5]),
    );
  });

  it('reads the 14 exams with their board and the default weights for a user without weights', async () => {
    const inputs = await inputsOf(clientA, userA.id);

    expect(inputs.exams).toHaveLength(14);
    expect(inputs.exams.find((exam) => exam.id === 'trt3')?.examBoardId).toBe('fumarc');
    expect(inputs.exams.find((exam) => exam.id === 'trt2')?.targetWeight).toBeCloseTo(0.05, 10);
    expect(inputs.incidences.length).toBeGreaterThan(0);
  });

  it('applies the effective weights of the user and only to that user (SPEC-005)', async () => {
    await writeExamWeightsFor(admin, userA.id, S1_UNITS);

    const mine = await inputsOf(clientA, userA.id);
    const theirs = await inputsOf(clientB, userB.id);

    expect(mine.exams.find((exam) => exam.id === 'trt2')?.targetWeight).toBeCloseTo(0.4, 10);
    expect(theirs.exams.find((exam) => exam.id === 'trt2')?.targetWeight).toBeCloseTo(0.05, 10);
  });
});
