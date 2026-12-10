import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbClient } from '@/shared/supabase';
import { createAnswers } from '#factories/answers';
import { createFakeTablesClient } from '#factories/fake-tables-client';
import {
  deleteUserBankData,
  importPaperAs,
  purgeFictitiousBank,
  setAIMode,
} from '#factories/question-bank';
import { l1Json, l2Json } from '#factories/question-batches';
import {
  createAdminClient,
  createUser,
  deleteSettings,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import { getExport } from './get-export';
import { getQuestionBank } from './get-question-bank';

const admin = createAdminClient();
let userA: TestUser;
let clientA: DbClient;

beforeAll(async () => {
  userA = await createUser(admin);
  clientA = await signInAs(userA);
});

afterAll(async () => {
  await purgeFictitiousBank(admin);
  await deleteUserBankData(admin, userA.id);
  await deleteUser(admin, userA.id);
});

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await purgeFictitiousBank(admin);
  await deleteUserBankData(admin, userA.id);
  await deleteSettings(admin, userA.id);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function bank(searchParams: Record<string, string> = {}, now = new Date()) {
  const result = await getQuestionBank(clientA, userA.id, searchParams, now);
  if (!result.ok) throw new Error('getQuestionBank failed');
  return result.value;
}

function cell(view: Awaited<ReturnType<typeof bank>>, topicId: string, boardId: string) {
  return view.coverage.rows
    .find((row) => row.topicId === topicId)
    ?.cells.find((candidate) => candidate.examBoardId === boardId);
}

describe('CA-42 — the question bank page', () => {
  it('counts distinct eligible questions, lists the paper and moves the coverage after an import', async () => {
    const before = await bank();
    const redesBefore = cell(before, 'redes', 'fcc')?.courts ?? 0;
    const bancoBefore = cell(before, 'banco_dados', 'fcc')?.courts ?? 0;
    const json = l1Json();
    const question44 = json.questions.find((question) => question.number === 44)!;
    (question44.topics as Array<Record<string, unknown>>).push({
      topic_id: 'banco_dados',
      subtopic: null,
    });
    await importPaperAs(clientA, json);

    const after = await bank();

    expect(after.totals.storedQuestions).toBe(before.totals.storedQuestions + 9);
    expect(after.totals.eligibleQuestions).toBe(before.totals.eligibleQuestions + 8);
    expect(after.totals.papers).toBe(before.totals.papers + 1);
    expect(after.totals.pendingGenerated).toBe(before.totals.pendingGenerated);
    expect(cell(after, 'redes', 'fcc')?.courts).toBe(redesBefore + 5);
    expect(cell(after, 'banco_dados', 'fcc')?.courts).toBe(bancoBefore + 4);
    const paper = after.papers.find((candidate) => candidate.agency === 'TRT-99')!;
    expect(paper).toMatchObject({
      examBoardId: 'fcc',
      agencyKind: 'court',
      year: 2024,
      questionCount: 9,
      annulledCount: 1,
      outdatedCount: 0,
      answerKeyStatus: 'final',
      href: `/questions/papers/${paper.id}`,
    });
  });

  it('counts a question that covers two topics once in the total and in each topic cell', async () => {
    const before = await bank();
    const redesBefore = cell(before, 'redes', 'fcc')?.courts ?? 0;
    const bancoBefore = cell(before, 'banco_dados', 'fcc')?.courts ?? 0;
    const json = l1Json();
    for (const question of json.questions) {
      question.topics = [
        { topic_id: 'banco_dados', subtopic: null },
        { topic_id: 'redes', subtopic: null },
      ];
    }
    await importPaperAs(clientA, json);

    const after = await bank();

    expect(after.totals.eligibleQuestions).toBe(before.totals.eligibleQuestions + 8);
    expect(cell(after, 'redes', 'fcc')?.courts).toBe(redesBefore + 8);
    expect(cell(after, 'banco_dados', 'fcc')?.courts).toBe(bancoBefore + 8);
  });

  it('shows the import notice, the outdated count, the preliminary key and the pending generated questions', async () => {
    const before = await bank();
    await admin.from('questions').insert({
      exam_board_id: 'cebraspe',
      format: 'true_false',
      statement: 'Item fictício pendente de revisão',
      answer_key: 'E',
      source: 'ai_manual',
    });
    await importPaperAs(clientA, l2Json());

    const view = await bank({ imported: '9', batch: 'paper' });

    expect(view.notice).toBe('Prova importada: 9 questões');
    expect(view.totals.pendingGenerated).toBe(before.totals.pendingGenerated + 1);
    expect(view.papers.find((paper) => paper.agency === 'TRT-99')).toMatchObject({
      outdatedCount: 1,
      answerKeyStatus: 'preliminary',
    });
    expect(view.totals.eligibleQuestions).toBe(before.totals.eligibleQuestions + 7);
  });

  it('shows the volume with the answers given in the app', async () => {
    const before = await bank();
    const { paperId } = await importPaperAs(clientA, l1Json());
    const question = await admin
      .from('questions')
      .select('id')
      .eq('paper_id', paperId)
      .limit(1)
      .single();
    await createAnswers(admin, userA.id, question.data!.id, [
      { correct: true, confidence: 'certain' },
      { correct: null },
    ]);

    const after = await bank();

    expect(after.volume.last7Days.inApp).toBe(before.volume.last7Days.inApp + 2);
    expect(after.volume.last30Days.inApp).toBe(before.volume.last30Days.inApp + 2);
    expect(after.volume.last7Days.total).toBe(
      after.volume.last7Days.inApp + after.volume.last7Days.external,
    );
  });

  it('uses the coverage target of ?target= and falls back to 30 with a warning when it is invalid', async () => {
    expect((await bank({ target: '5' })).coverageTarget).toBe(5);

    const invalid = await bank({ target: 'abc' });

    expect(invalid.coverageTarget).toBe(30);
    expect(invalid.warning).toContain('meta de cobertura');
  });

  it('keeps the bank, the coverage and the export available with the AI off', async () => {
    await setAIMode(admin, userA.id, 'off');

    const view = await bank();
    const exported = await getExport(clientA, new Date());

    expect(view.aiMode).toBe('off');
    expect(exported.ok).toBe(true);
  });

  it('answers a load failure instead of throwing', async () => {
    const { client } = createFakeTablesClient({ throwOn: ['settings:select'] });

    const result = await getQuestionBank(client, 'fake-user', {}, new Date());

    expect(result).toEqual({ ok: false, error: 'load_failed' });
  });
});

describe('CA-43 — export of the bank', () => {
  it('names the file by day and exports papers, questions in the import format and generated ones', async () => {
    const { paperId } = await importPaperAs(clientA, l2Json());
    const generated = await admin
      .from('questions')
      .insert({
        exam_board_id: 'cebraspe',
        format: 'true_false',
        statement: 'Item fictício exportado',
        answer_key: 'E',
        source: 'ai_manual',
        commentary_md: 'Comentário fictício.',
        commentary_source: 'ai_manual',
        reviewed_at: '2026-11-29T12:00:00Z',
        content_hash: `v1:${'a'.repeat(64)}`,
      })
      .select('id')
      .single();
    if (generated.error) throw generated.error;
    await admin
      .from('question_topics')
      .insert({ question_id: generated.data.id, topic_id: 'ia_ml' });
    await createAnswers(
      admin,
      userA.id,
      (await admin.from('questions').select('id').eq('paper_id', paperId).limit(1).single()).data!
        .id,
      [{ correct: true }],
    );
    await admin.from('external_results').insert({
      user_id: userA.id,
      topic_id: 'redes',
      question_count: 10,
      correct_count: 5,
      answered_on: '2026-11-29',
    });

    const result = await getExport(clientA, new Date('2026-11-30T15:00:00Z'));

    if (!result.ok) throw new Error('export failed');
    expect(result.value.fileName).toBe('gabarita-questoes-2026-11-30.json');
    const body = result.value.body as {
      schema_version: number;
      exported_at: string;
      papers: Array<{ paper: Record<string, unknown>; questions: Array<Record<string, unknown>> }>;
      generated_questions: Array<Record<string, unknown>>;
    };
    expect(Object.keys(body).sort()).toEqual([
      'exported_at',
      'generated_questions',
      'papers',
      'schema_version',
    ]);
    expect(body.schema_version).toBe(1);
    expect(body.exported_at).toBe('2026-11-30T15:00:00.000Z');
    const exportedPaper = body.papers.find((entry) => entry.paper.agency === 'TRT-99')!;
    expect(exportedPaper.paper).toMatchObject({
      exam_board_id: 'fcc',
      agency_kind: 'court',
      year: 2024,
      answer_key_status: 'preliminary',
    });
    expect(exportedPaper.questions.map((question) => question.number)).toEqual([
      41, 42, 43, 44, 45, 46, 47, 48, 50,
    ]);
    const first = exportedPaper.questions[0]!;
    expect(Object.keys(first).sort()).toEqual(
      [
        'annulled',
        'answer_key',
        'base_text',
        'commentary_md',
        'content_hash',
        'format',
        'number',
        'options',
        'outdated',
        'statement',
        'topics',
      ].sort(),
    );
    expect(first.content_hash).toMatch(/^v1:[0-9a-f]{64}$/);
    expect(exportedPaper.questions.find((question) => question.number === 47)).toMatchObject({
      annulled: true,
      answer_key: null,
    });
    expect(exportedPaper.questions.find((question) => question.number === 42)?.outdated).toEqual({
      reason: 'Cobra a versão 2013 da norma fictícia NF-1',
      replaced_by: 'NF-1:2022',
      marked_on: '2026-11-30',
    });
    const exportedGenerated = body.generated_questions.find(
      (question) => question.statement === 'Item fictício exportado',
    );
    expect(exportedGenerated).toMatchObject({
      source: 'ai_manual',
      reviewed_at: '2026-11-29T12:00:00.000Z',
      content_hash: `v1:${'a'.repeat(64)}`,
      topics: [{ topic_id: 'ia_ml', subtopic: null }],
    });
  });

  it('leaves the personal data (answers and external results) out of the file', async () => {
    const result = await getExport(clientA, new Date());

    if (!result.ok) throw new Error('export failed');
    const text = JSON.stringify(result.value.body);
    expect(text).not.toContain('external_results');
    expect(text).not.toContain('"answers"');
    expect(text).not.toContain('guessed_correct_count');
  });
});
