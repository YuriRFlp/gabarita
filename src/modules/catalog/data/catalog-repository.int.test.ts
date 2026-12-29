import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import {
  createAdminClient,
  createPublicClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { readCatalog, readCourtDetail } from './catalog-repository';

const COURT = 'int_catalog_court';
const EXAMS = ['int_catalog_exam', 'int_catalog_exam_2'] as const;
const [PAST, NEXT] = EXAMS;
const PAST_POSITION = `${PAST}__analyst_it`;
const NEXT_POSITION = `${NEXT}__analyst_it`;

const admin = createAdminClient();
let user: TestUser;
let client: DbClient;

async function must(query: PromiseLike<{ error: unknown }>) {
  const { error } = await query;
  if (error) throw error;
}

async function removeFixture() {
  // The next edition declares the past one as basis, so it has to go first.
  await must(admin.from('exams').delete().eq('id', NEXT));
  await must(admin.from('exams').delete().eq('id', PAST));
  await must(admin.from('courts').delete().eq('id', COURT));
}

beforeAll(async () => {
  user = await createUser(admin);
  client = await signInAs(user);
  await removeFixture();
  await must(
    admin.from('courts').insert({
      id: COURT,
      acronym: 'TINT',
      name: 'Tribunal de Teste de Integração',
      sphere: 'federal',
      branch: 'labor',
      seat_state: 'MG',
      seat_city: 'Belo Horizonte',
      states: ['MG', 'ES'],
      verified_at: '2026-12-28',
    }),
  );
  const common = { source_url: 'https://www.example.com', verified_at: '2026-12-28' };
  await must(
    admin.from('exams').insert([
      { ...common, id: PAST, year: 2022, status: 'expected' },
      { ...common, id: NEXT, year: null, status: 'expected' },
    ]),
  );
  await must(
    admin.from('exam_courts').insert(EXAMS.map((exam_id) => ({ exam_id, court_id: COURT }))),
  );
  await must(
    admin.from('exam_positions').insert([
      {
        id: PAST_POSITION,
        exam_id: PAST,
        position_id: 'analyst_it',
        notice_title: 'Analista de TI',
        initial_salary: 12455.3,
        salary_year: 2022,
        exam_date: '2022-10-23',
        exam_shift: 'morning',
      },
      {
        id: NEXT_POSITION,
        exam_id: NEXT,
        position_id: 'analyst_it',
        notice_title: 'Analista de TI',
      },
    ]),
  );
  const matrix = [
    { topic_id: 'redes', value: 1 },
    { topic_id: 'ageis', value: 0.5 },
    { topic_id: 'ingles', value: 0 },
  ];
  await must(
    admin
      .from('position_incidences')
      .insert(
        matrix.map((row) => ({ ...row, exam_position_id: PAST_POSITION, basis: 'own_notice' })),
      ),
  );
  await must(
    admin.from('position_incidences').insert(
      matrix.map((row) => ({
        ...row,
        exam_position_id: NEXT_POSITION,
        basis: 'previous_notice',
        basis_exam_position_id: PAST_POSITION,
      })),
    ),
  );
});

afterAll(async () => {
  await removeFixture();
  await deleteUser(admin, user.id);
});

describe('SPEC-008 CA-18 — readCourtDetail', () => {
  it('reads the court, its exams and the program of each position', async () => {
    const result = await readCourtDetail(client, COURT);
    if (!result.ok || !result.value) throw new Error('the court was not read');
    const { court, exams, positions } = result.value;

    expect(court).toMatchObject({ acronym: 'TINT', states: ['MG', 'ES'], national: false });
    expect(exams).toHaveLength(2);
    expect(exams.find(({ id }) => id === NEXT)).toMatchObject({
      courtIds: [COURT],
      year: null,
      examBoardName: null,
    });
    expect(positions.find(({ id }) => id === PAST_POSITION)).toMatchObject({
      position: { id: 'analyst_it', level: 'analyst' },
      initialSalary: { amount: 12455.3, year: 2022 },
      examDate: '2022-10-23',
      examShift: 'morning',
      program: { kind: 'own_notice', covered: 1, partial: 1 },
    });
    expect(positions.find(({ id }) => id === NEXT_POSITION)).toMatchObject({
      initialSalary: null,
      program: {
        kind: 'previous_notice',
        fromExamPositionId: PAST_POSITION,
        fromYear: 2022,
        covered: 1,
        partial: 1,
      },
    });
  });

  it('answers null for a court that does not exist', async () => {
    expect(await readCourtDetail(client, 'inexistente')).toEqual({ ok: true, value: null });
  });
});

describe('SPEC-008 CA-15 — readCatalog', () => {
  it('reads the 14 courts of batch 0 with their exams and positions', async () => {
    const result = await readCatalog(client);
    if (!result.ok) throw new Error('the catalog was not read');
    const seeded = result.value.filter(({ court }) => court.id !== COURT);

    expect(seeded.length).toBeGreaterThanOrEqual(14);
    expect(seeded.find(({ court }) => court.id === 'trt3')).toMatchObject({
      exams: expect.arrayContaining([expect.objectContaining({ id: 'trt3', year: 2022 })]),
      positions: expect.arrayContaining([expect.objectContaining({ id: 'trt3__analyst_it' })]),
    });
  });

  it('gives nothing to a visitor without session', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = await readCatalog(createPublicClient());
    expect(result.ok ? result.value : []).toEqual([]);
    vi.restoreAllMocks();
  });
});
