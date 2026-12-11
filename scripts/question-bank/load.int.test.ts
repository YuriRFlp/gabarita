import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EXAM_PAPERS_BANK, LOAD_NOW, P1_ID, P2_ID, paperFile } from '#factories/exam-papers';
import { insertExistingQuestion, purgeFictitiousBank } from '#factories/question-bank';
import {
  createAdminClient,
  createUser,
  deleteUser,
  signInAs,
  type TestUser,
} from '#factories/users';
import {
  readCoverageRows,
  readPracticeCandidates,
} from '../../src/modules/questions/data/questions-repository.ts';
import { formatContentHash } from '../../src/modules/questions/domain/content-hash.ts';
import { examPaperToBatch } from '../../src/modules/questions/domain/exam-paper-file.ts';
import { validatePaperBatch } from '../../src/modules/questions/domain/import-validation.ts';
import { filterPracticeCandidates } from '../../src/modules/questions/domain/practice.ts';
import type { DbClient } from '../../src/shared/supabase/types.ts';
import { openLoadTarget, type LoadTarget } from './load-target.ts';
import { loadQuestionBank, readBankFiles, type LoadDeps } from './load.ts';

const TOPICS = ['banco_dados', 'redes', 'seg_infra'];
const admin = createAdminClient();
let user: TestUser;
let userClient: DbClient;

const sha256Hex = async (text: string) => createHash('sha256').update(text).digest('hex');

async function hashOfFixtureQuestion(paperId: string, number: number): Promise<string> {
  const target = await openLoadTarget({ kind: 'local', readOnly: true });
  try {
    const ctx = await target.readCatalog();
    const converted = examPaperToBatch(paperFile(paperId), ctx);
    if (!converted.ok) throw new Error(JSON.stringify(converted.issues));
    const validation = validatePaperBatch(
      converted.batch,
      paperFile(paperId).questions.length,
      ctx,
      LOAD_NOW,
    );
    if (!validation.ok) throw new Error(JSON.stringify(validation.issues));
    const question = validation.questions.find((candidate) => candidate.number === number)!;
    return formatContentHash(await sha256Hex(question.canonicalContent));
  } finally {
    await target.close();
  }
}

async function storedPapers() {
  const { data, error } = await admin
    .from('papers')
    .select('source_key, answer_key_status, questions(number)')
    .in('source_key', [P1_ID, P2_ID])
    .order('source_key');
  if (error) throw error;
  return data.map((paper) => ({
    sourceKey: paper.source_key,
    answerKeyStatus: paper.answer_key_status,
    numbers: paper.questions.map((question) => question.number).sort(),
  }));
}

async function purge(): Promise<void> {
  const { data, error } = await admin.from('papers').select('id').in('source_key', [P1_ID, P2_ID]);
  if (error) throw error;
  const ids = data.map((paper) => paper.id);
  const questions = await admin.from('questions').delete().in('paper_id', ids);
  if (questions.error) throw questions.error;
  const papers = await admin.from('papers').delete().in('id', ids);
  if (papers.error) throw papers.error;
  await purgeFictitiousBank(admin);
}

async function load(overrides: Partial<LoadDeps> = {}) {
  const lines: string[] = [];
  const code = await loadQuestionBank({
    args: ['--bank', EXAM_PAPERS_BANK],
    repoRoot: process.cwd(),
    env: {},
    now: LOAD_NOW,
    readBank: readBankFiles,
    // The fixtures are versioned on purpose; the guard itself is covered by the unit tests.
    isVersioned: async () => false,
    linkedRef: async () => null,
    poolerUrl: async () => null,
    rootCertificate: async () => null,
    openTarget: openLoadTarget,
    sha256Hex,
    confirm: async () => '',
    log: (line) => lines.push(line),
    ...overrides,
  });
  return { code, output: lines.join('\n') };
}

beforeAll(async () => {
  user = await createUser(admin);
  userClient = await signInAs(user);
});

afterAll(async () => {
  await purge();
  await deleteUser(admin, user.id);
});

beforeEach(purge);
afterEach(purge);

describe('CA-12 — --check contra o banco local', () => {
  it('não grava nada', async () => {
    const result = await load({ args: ['--bank', EXAM_PAPERS_BANK, '--check'] });

    expect(result.code).toBe(0);
    expect(result.output).toContain('2 provas a carregar');
    expect(await storedPapers()).toEqual([]);
  });

  it('usa uma sessão em que o banco recusa a gravação', async () => {
    const target = await openLoadTarget({ kind: 'local', readOnly: true });
    try {
      const result = await target.loadPaper(
        {
          source_key: P1_ID,
          exam_board_id: 'fcc',
          agency: 'TRT-99',
          agency_kind: 'court',
          year: 2024,
          position: 'Cargo fictício',
          source_url: 'https://www.trt99.jus.br/a.pdf',
        },
        [{ number: 1 }],
      );

      expect(result).toMatchObject({ ok: false, code: '25006' });
    } finally {
      await target.close();
    }
  });
});

describe('CA-14 — gravação por prova', () => {
  it('mantém a anterior, não deixa linha da que falhou e completa na repetição', async () => {
    // Files run in name order: P2 first, then P1. The collider appears between the two writes.
    const collider = await hashOfFixtureQuestion(P1_ID, 6);
    const openWithCollision = async (
      options: Parameters<typeof openLoadTarget>[0],
    ): Promise<LoadTarget> => {
      const target = await openLoadTarget(options);
      let writes = 0;
      return {
        ...target,
        loadPaper: async (paper, questions) => {
          writes += 1;
          if (writes === 2) await insertExistingQuestion(admin, collider);
          return target.loadPaper(paper, questions);
        },
      };
    };

    const failed = await load({ openTarget: openWithCollision });

    expect(failed.code).toBe(1);
    expect(failed.output).toContain(`Falha em ${P1_ID}: uma das questões já está no banco.`);
    expect((await storedPapers()).map((paper) => paper.sourceKey)).toEqual([P2_ID]);
    const orphans = await admin
      .from('questions')
      .select('id')
      .like('statement', 'Enunciado fictício da questão%')
      .not('paper_id', 'is', null);
    expect(orphans.data).toEqual([]);

    await purgeCollider(collider);
    const again = await load();

    expect(again.code).toBe(0);
    expect(again.output).toContain('Já carregada');
    expect(again.output).toContain(`Carregada: ${P1_ID} (5 questões).`);
  });
});

async function purgeCollider(contentHash: string): Promise<void> {
  const { error } = await admin
    .from('questions')
    .delete()
    .eq('content_hash', contentHash)
    .is('paper_id', null);
  if (error) throw error;
}

async function coverage(): Promise<Record<string, number>> {
  const rows = await readCoverageRows(userClient);
  if (!rows.ok) throw new Error('coverage read failed');
  const counts: Record<string, number> = Object.fromEntries(TOPICS.map((id) => [id, 0]));
  for (const row of rows.value) {
    if (row.outdated || !TOPICS.includes(row.topicId)) continue;
    counts[row.topicId]! += row.questionCount;
  }
  return counts;
}

async function practiceQuestions() {
  const found: Array<{ source: string; number: number; preliminary: boolean }> = [];
  for (const topicId of TOPICS) {
    const candidates = await readPracticeCandidates(userClient, user.id, {
      topicId,
      examBoardIds: ['fcc', 'cebraspe'],
    });
    if (!candidates.ok) throw new Error('practice read failed');
    const eligible = filterPracticeCandidates(
      candidates.value,
      { topicId, examBoardIds: ['fcc', 'cebraspe'], layer: 'courts', sinceYear: null },
      { id: topicId, category: 'specific', courtOnly: false, recencyWindowYears: null },
      LOAD_NOW,
    ).candidates;
    for (const candidate of eligible) {
      const { data, error } = await userClient
        .from('questions')
        .select('number, papers(source_key)')
        .eq('id', candidate.questionId)
        .single();
      if (error) throw error;
      const source = data.papers?.source_key;
      if (source !== P1_ID && source !== P2_ID) continue;
      found.push({
        source,
        number: data.number!,
        preliminary: candidate.paper?.answerKeyStatus === 'preliminary',
      });
    }
  }
  return found.sort((a, b) => a.source.localeCompare(b.source) || a.number - b.number);
}

describe('CA-18 — carga de P1 e P2 até a prática', () => {
  it('grava 2 provas e 8 questões, e a repetição não muda as contagens', async () => {
    // Boards and formats differ, so P2 item 4 cannot hash like P1 question 6: it is stored beforehand.
    await insertExistingQuestion(admin, await hashOfFixtureQuestion(P2_ID, 4), 'cebraspe');
    const before = await coverage();

    const first = await load();

    expect(first.code).toBe(0);
    expect(first.output).toContain('Já no banco: questão 4');
    expect(first.output).toContain('2 provas carregadas, 8 questões gravadas; 0 bloqueadas.');
    expect(await storedPapers()).toEqual([
      { sourceKey: P2_ID, answerKeyStatus: 'preliminary', numbers: [1, 2, 3] },
      { sourceKey: P1_ID, answerKeyStatus: 'final', numbers: [3, 5, 6, 7, 8] },
    ]);

    const after = await coverage();
    // The view also counts the annulled question 3, flagged in its own column.
    expect(Object.fromEntries(TOPICS.map((id) => [id, after[id]! - before[id]!]))).toEqual({
      banco_dados: 3,
      redes: 2,
      seg_infra: 2,
    });

    expect(await practiceQuestions()).toEqual([
      { source: P2_ID, number: 1, preliminary: true },
      { source: P2_ID, number: 2, preliminary: true },
      { source: P2_ID, number: 3, preliminary: true },
      { source: P1_ID, number: 5, preliminary: false },
      { source: P1_ID, number: 6, preliminary: false },
      { source: P1_ID, number: 7, preliminary: false },
    ]);

    const second = await load();

    expect(second.code).toBe(0);
    expect(second.output.match(/Já carregada/g)).toHaveLength(2);
    expect(await coverage()).toEqual(after);
    expect((await storedPapers()).flatMap((paper) => paper.numbers)).toHaveLength(8);
  });
});
