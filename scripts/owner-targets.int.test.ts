import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAdminClient, createUser, deleteUser, type TestUser } from '#factories/users';
import { connectionConfig } from './db-connection.ts';
import {
  buildOwnerTargetsStatements,
  saveOwnerTargets,
  type OwnerTargetsFile,
} from './owner-targets.ts';

const admin = createAdminClient();
const LOCAL = { kind: 'local', readOnly: false } as const;
let owner: TestUser;
let other: TestUser;

const fileFor = (
  email: string,
  ...targets: Array<[id: string, weight: number]>
): OwnerTargetsFile => ({
  email,
  targets: targets.map(([id, weight]) => ({
    exam_position_id: `${id}__analyst_it`,
    weight,
    enrolled: false,
    estimated_exam_date: null,
  })),
});

/** Every column, timestamps included, to notice a row that was rewritten with the same values. */
async function targetsOf(user: TestUser) {
  const { data, error } = await admin
    .from('user_targets')
    .select('*')
    .eq('user_id', user.id)
    .order('exam_position_id');
  if (error) throw error;
  return data;
}

const weightsOf = async (user: TestUser) =>
  (await targetsOf(user)).map((row) => [row.exam_position_id, row.weight]);

beforeAll(async () => {
  owner = await createUser(admin);
  other = await createUser(admin);
});

afterAll(async () => {
  await deleteUser(admin, owner.id);
  await deleteUser(admin, other.id);
});

beforeEach(async () => {
  await saveOwnerTargets(LOCAL, fileFor(other.email, ['trt3', 4], ['trt4', 6]));
  await saveOwnerTargets(LOCAL, fileFor(owner.email, ['trt3', 1], ['tjmg', 2]));
});

describe('SPEC-008 CA-23 — owner:targets on the local database', () => {
  it('makes the targets of the owner equal to the file and leaves the other user alone', async () => {
    expect(await saveOwnerTargets(LOCAL, fileFor(owner.email, ['trt3', 10], ['trt2', 5]))).toBe(
      'saved',
    );

    expect(await weightsOf(owner)).toEqual([
      ['trt2__analyst_it', 5],
      ['trt3__analyst_it', 10],
    ]);
    // Fixed values: trt4 is not in the file of the owner, so a delete that reached this user would show.
    expect(await weightsOf(other)).toEqual([
      ['trt3__analyst_it', 4],
      ['trt4__analyst_it', 6],
    ]);
  });

  it('changes nothing when it runs again', async () => {
    const before = await targetsOf(owner);

    await saveOwnerTargets(LOCAL, fileFor(owner.email, ['trt3', 1], ['tjmg', 2]));

    expect(await targetsOf(owner)).toEqual(before);
  });

  it('finds the user whatever the case of the e-mail', async () => {
    const file = fileFor(owner.email.toUpperCase(), ['trt3', 3]);

    expect(await saveOwnerTargets(LOCAL, file)).toBe('saved');
    expect(await weightsOf(owner)).toEqual([['trt3__analyst_it', 3]]);
  });

  it('saves nothing for an unknown e-mail', async () => {
    const before = [await targetsOf(owner), await targetsOf(other)];

    expect(await saveOwnerTargets(LOCAL, fileFor('ninguem@example.com', ['trt3', 9]))).toBe(
      'user_not_found',
    );
    expect([await targetsOf(owner), await targetsOf(other)]).toEqual(before);
  });

  it('keeps the previous targets when one of the new ones is refused', async () => {
    const before = await targetsOf(owner);

    await expect(
      saveOwnerTargets(LOCAL, fileFor(owner.email, ['trt3', 9], ['nada', 1])),
    ).rejects.toThrow();
    expect(await targetsOf(owner)).toEqual(before);
  });

  it('is kept away from the other user by RLS alone, without the filter of the delete', async () => {
    const client = new pg.Client(connectionConfig(LOCAL));
    await client.connect();
    try {
      await client.query('begin');
      const [claims, role] = buildOwnerTargetsStatements(
        fileFor(owner.email, ['trt3', 1]),
        owner.id,
      );
      await client.query(claims!.text, claims!.values);
      await client.query(role!.text);
      const { rows } = await client.query<{ user_id: string }>(
        'delete from user_targets returning user_id',
      );
      expect(new Set(rows.map((row) => row.user_id))).toEqual(new Set([owner.id]));
    } finally {
      await client.query('rollback');
      await client.end();
    }
  });

  it('writes as authenticated with the id of the owner', () => {
    const [claims, role] = buildOwnerTargetsStatements(fileFor(owner.email, ['trt3', 1]), owner.id);

    expect(claims?.values).toEqual([JSON.stringify({ sub: owner.id, role: 'authenticated' })]);
    expect(role?.text).toBe('set local role authenticated');
  });
});
