import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { DATABASE_ERROR } from '#factories/fake-supabase-client';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import {
  createAdminClient,
  createUser,
  deleteSettings,
  deleteUser,
  setTargetExamDate,
  signInAs,
  type TestUser,
} from '#factories/users';
import { getExamDateNotice } from './get-exam-date-notice';

const admin = createAdminClient();
const EXAM = '2027-03-10';
let user: TestUser;
let client: DbClient;

beforeAll(async () => {
  user = await createUser(admin);
  client = await signInAs(user);
});

afterAll(async () => {
  await deleteUser(admin, user.id);
});

beforeEach(async () => {
  await deleteSettings(admin, user.id);
  await setTargetExamDate(admin, user.id, EXAM);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SPEC-019 CA-25 — getExamDateNotice', () => {
  it('gives the final stretch with the days left', async () => {
    await expect(
      getExamDateNotice(client, user.id, new Date('2027-03-01T15:00:00Z')),
    ).resolves.toEqual({ phase: 'final_stretch', examDate: EXAM, daysLeft: 9 });
  });

  it('gives the exam day and the days after the exam', async () => {
    await expect(
      getExamDateNotice(client, user.id, new Date('2027-03-10T03:00:00Z')),
    ).resolves.toMatchObject({ phase: 'exam_day', daysLeft: 0 });
    await expect(
      getExamDateNotice(client, user.id, new Date('2027-03-11T12:00:00Z')),
    ).resolves.toMatchObject({ phase: 'after_exam', daysLeft: -1 });
  });

  it('gives no notice in the regular phase, without a date or without a settings row', async () => {
    await expect(
      getExamDateNotice(client, user.id, new Date('2027-02-09T12:00:00Z')),
    ).resolves.toBeNull();

    await setTargetExamDate(admin, user.id, null);
    await expect(getExamDateNotice(client, user.id, new Date())).resolves.toBeNull();

    await deleteSettings(admin, user.id);
    await expect(getExamDateNotice(client, user.id, new Date())).resolves.toBeNull();
  });

  it('gives no notice and logs when the date cannot be read', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = createFakeTablesClient({
      results: { 'settings:select': { data: null, error: DATABASE_ERROR } },
    }).client;
    const rejecting = createFakeTablesClient({ throwOn: ['settings:select'] }).client;

    await expect(getExamDateNotice(failing, user.id, new Date())).resolves.toBeNull();
    await expect(getExamDateNotice(rejecting, user.id, new Date())).resolves.toBeNull();
    expect(log).toHaveBeenCalled();
  });
});
