import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  countRowsByTable,
  createPersonalRows,
  createReferenceRows,
  deleteReferenceRows,
  PERSONAL_TABLES,
  type PersonalRows,
  type ReferenceRows,
} from '#factories/personal-rows';
import { createAdminClient, createUser, deleteUser, type TestUser } from '#factories/users';

const ALL_TABLES = [...PERSONAL_TABLES, 'review_logs', 'mock_exam_questions'];

describe('CA-10 — Auth user deletion cascades to every personal and child table', () => {
  const admin = createAdminClient();
  let reference: ReferenceRows;
  let userA: TestUser;
  let userB: TestUser;
  let rowsA: PersonalRows;
  let rowsB: PersonalRows;

  beforeAll(async () => {
    reference = await createReferenceRows(admin);
    userA = await createUser(admin);
    userB = await createUser(admin);
    rowsA = await createPersonalRows(admin, userA.id, reference);
    rowsB = await createPersonalRows(admin, userB.id, reference);
  });

  afterAll(async () => {
    await deleteUser(admin, userA.id).catch(() => undefined);
    await deleteUser(admin, userB.id).catch(() => undefined);
    await deleteReferenceRows(admin, reference);
  });

  it('starts with one row for each user in every personal and child table', async () => {
    const before = await countRowsByTable(admin, userA.id, rowsA);

    for (const table of ALL_TABLES) expect(before[table], table).toBe(1);
  });

  it('removes every row of the deleted user and keeps the other user rows unchanged', async () => {
    const beforeB = await countRowsByTable(admin, userB.id, rowsB);

    const { error } = await admin.auth.admin.deleteUser(userA.id);

    expect(error).toBeNull();
    const afterA = await countRowsByTable(admin, userA.id, rowsA);
    for (const table of ALL_TABLES) expect(afterA[table], table).toBe(0);
    expect(await countRowsByTable(admin, userB.id, rowsB)).toEqual(beforeB);
  });
});

describe('CA-9 — user factory relies on the cascade', () => {
  it('deleteUser removes the user and its settings without deleting settings first', async () => {
    const admin = createAdminClient();
    const user = await createUser(admin);
    const inserted = await admin.from('settings').insert({ user_id: user.id });
    expect(inserted.error).toBeNull();

    await deleteUser(admin, user.id);

    const settings = await admin
      .from('settings')
      .select('user_id', { count: 'exact', head: true })
      .eq('user_id', user.id);
    expect(settings.count).toBe(0);
    const found = await admin.auth.admin.getUserById(user.id);
    expect(found.data.user).toBeNull();
  });

  it('rejects a personal row for a user that does not exist in auth.users', async () => {
    const admin = createAdminClient();

    const { error } = await admin
      .from('settings')
      .insert({ user_id: '00000000-0000-0000-0000-00000000dead' });

    expect(error?.code).toBe('23503');
  });
});
