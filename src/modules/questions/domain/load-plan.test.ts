import { describe, expect, it } from 'vitest';
import { LOAD_NOW, P1_ID, loadContext, paperFile } from '#factories/exam-papers';
import { examPaperToBatch } from './exam-paper-file';
import { validatePaperBatch } from './import-validation';
import { describeLoadIssue, planPaperLoad, type LoadIssue } from './load-plan';

type PlanInput = Parameters<typeof planPaperLoad>[0];

const STORED_AT = new Date('2026-12-01T12:00:00Z');
const hashOfNumber = (number: number) => `hash-${number}`;

function planInput(override: Partial<PlanInput> = {}): PlanInput {
  const converted = examPaperToBatch(paperFile(P1_ID), loadContext());
  if (!converted.ok) throw new Error('invalid fixture');
  const validation = validatePaperBatch(converted.batch, 8, loadContext(), LOAD_NOW);
  return {
    sourceKey: P1_ID,
    batch: converted.batch,
    validation,
    hashes: new Map([3, 5, 6, 7, 8].map((number) => [number, hashOfNumber(number)])),
    storedBySourceKey: null,
    storedByNaturalKey: null,
    existingHashes: new Map(),
    lowConfidence: converted.lowConfidence,
    ...override,
  };
}

function readyPlan(override: Partial<PlanInput> = {}) {
  const plan = planPaperLoad(planInput(override));
  if (plan.kind !== 'ready') throw new Error(`expected ready, got ${plan.kind}`);
  return plan;
}

const existing = (...numbers: number[]) =>
  new Map(
    numbers.map((number) => [hashOfNumber(number), { sourceKey: 'outra-prova', number: 12 }]),
  );

describe('CA-8 — planPaperLoad', () => {
  it('responde already_loaded com a data quando o source_key está no banco', () => {
    const stored = { id: 'p', sourceKey: P1_ID, createdAt: STORED_AT };

    const plan = planPaperLoad(
      planInput({ storedBySourceKey: stored, storedByNaturalKey: stored }),
    );

    expect(plan).toEqual({ kind: 'already_loaded', sourceKey: P1_ID, loadedAt: STORED_AT });
  });

  it.each([null, 'outro-arquivo'])(
    'bloqueia quando a chave natural existe com source_key %s',
    (sourceKey) => {
      const stored = { id: 'p-1', sourceKey, createdAt: STORED_AT };

      const plan = planPaperLoad(planInput({ storedByNaturalKey: stored }));

      expect(plan).toEqual({
        kind: 'blocked',
        sourceKey: P1_ID,
        issues: [{ kind: 'paper_exists_without_source_key', paperId: 'p-1' }],
      });
    },
  );

  it('bloqueia com os problemas da validação do lote', () => {
    const issues = [{ kind: 'unknown_exam' } as const];

    const plan = planPaperLoad(planInput({ validation: { ok: false, issues } }));

    expect(plan).toEqual({ kind: 'blocked', sourceKey: P1_ID, issues });
  });

  it('tira da gravação a questão com hash já no banco e informa onde está', () => {
    const plan = readyPlan({ existingHashes: existing(7) });

    expect(plan.questions.map((question) => question.number)).toEqual([3, 5, 6, 8]);
    expect(plan.alreadyInBank).toEqual([
      { number: 7, existingSourceKey: 'outra-prova', existingNumber: 12 },
    ]);
    expect(plan.lowConfidence).toEqual([]);
  });

  it('responde nothing_to_load quando todas já estão no banco', () => {
    const plan = planPaperLoad(planInput({ existingHashes: existing(3, 5, 6, 7, 8) }));

    expect(plan).toMatchObject({ kind: 'nothing_to_load', sourceKey: P1_ID });
    expect(plan.kind === 'nothing_to_load' && plan.skipped).toHaveLength(3);
    expect(plan.kind === 'nothing_to_load' && plan.alreadyInBank).toHaveLength(5);
  });

  it('falha se faltar o hash de uma questão', () => {
    expect(() => planPaperLoad(planInput({ hashes: new Map() }))).toThrow(
      'missing content hash for question 3',
    );
  });
});

describe('CA-9 — plano ready de P1', () => {
  it('traz 5 questões, 1 desatualizada, 3 puladas e o aviso de confiança baixa', () => {
    const plan = readyPlan();

    expect(plan.questions.map((question) => [question.number, question.annulled])).toEqual([
      [3, true],
      [5, false],
      [6, false],
      [7, false],
      [8, false],
    ]);
    expect(plan.questions.filter((question) => question.outdated !== null)).toHaveLength(1);
    expect(plan.skipped.map((skipped) => skipped.reason)).toEqual([
      'general_topic',
      'general_topic',
      'figure',
    ]);
    expect(plan.lowConfidence).toEqual([{ number: 7, topicId: 'seg_infra' }]);
  });

  it('marca a desatualizada à meia-noite de Brasília (CA-6)', () => {
    const outdatedAt = readyPlan().questions.map((question) => question.outdatedAt);

    expect(outdatedAt).toEqual([null, null, null, null, new Date('2026-11-30T03:00:00Z')]);
  });
});

describe('describeLoadIssue', () => {
  const ref = { index: 0, questionNumber: 4 };

  it.each<[LoadIssue, string]>([
    [{ kind: 'needs_manual_check', number: 4 }, 'Questão 4: marcada para conferência manual'],
    [{ kind: 'paper_exists_without_source_key', paperId: 'x' }, 'Já existe uma prova'],
    [{ kind: 'general_topic', topicId: 'portugues', ...ref }, 'Questão 4: mistura assunto geral'],
    [{ kind: 'unknown_exam_board', name: 'Inventada' }, 'Banca desconhecida: "Inventada".'],
    [{ kind: 'unknown_exam_board' }, 'A banca informada não existe.'],
    [{ kind: 'missing_key', ...ref }, 'Questão 4: falta o gabarito'],
  ])('descreve %o em português', (issue, message) => {
    expect(describeLoadIssue(issue)).toContain(message);
  });
});
