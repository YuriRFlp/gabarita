// Explicit extensions: scripts/question-bank loads these files with Node's type stripping.
import { calendarDayStart } from './calendar.ts';
import type { FileIssue, LowConfidence } from './exam-paper-file';
import { describeIssue } from './import-messages.ts';
import type {
  BatchPaper,
  BatchValidation,
  ImportIssue,
  ImportWarning,
  PaperBatch,
  SkippedQuestion,
  ValidQuestion,
} from './question-types';

export type StoredPaperRef = { id: string; sourceKey: string | null; createdAt: Date };
export type ExistingQuestionRef = { sourceKey: string | null; number: number | null };
export type HashedValidQuestion = ValidQuestion & { contentHash: string };
export type LoadQuestion = HashedValidQuestion & { outdatedAt: Date | null };

export type LoadIssue =
  FileIssue | ImportIssue | { kind: 'paper_exists_without_source_key'; paperId: string };

export type AlreadyInBank = {
  number: number;
  existingSourceKey: string | null;
  existingNumber: number | null;
};

export type PaperLoadPlan =
  | { kind: 'already_loaded'; sourceKey: string; loadedAt: Date }
  | { kind: 'blocked'; sourceKey: string; issues: ReadonlyArray<LoadIssue> }
  | {
      kind: 'nothing_to_load';
      sourceKey: string;
      alreadyInBank: ReadonlyArray<AlreadyInBank>;
      skipped: ReadonlyArray<SkippedQuestion>;
    }
  | {
      kind: 'ready';
      sourceKey: string;
      paper: BatchPaper;
      questions: ReadonlyArray<LoadQuestion>;
      alreadyInBank: ReadonlyArray<AlreadyInBank>;
      skipped: ReadonlyArray<SkippedQuestion>;
      warnings: ReadonlyArray<ImportWarning>;
      lowConfidence: ReadonlyArray<LowConfidence>;
    };

/** Decides what to do with one paper; the hashes come from outside because Web Crypto is async. */
export function planPaperLoad(input: {
  sourceKey: string;
  batch: PaperBatch;
  validation: BatchValidation;
  hashes: ReadonlyMap<number, string>;
  storedBySourceKey: StoredPaperRef | null;
  storedByNaturalKey: StoredPaperRef | null;
  existingHashes: ReadonlyMap<string, ExistingQuestionRef>;
  lowConfidence: ReadonlyArray<LowConfidence>;
}): PaperLoadPlan {
  const { sourceKey, batch, validation, storedBySourceKey, storedByNaturalKey } = input;
  if (storedBySourceKey) {
    return { kind: 'already_loaded', sourceKey, loadedAt: storedBySourceKey.createdAt };
  }
  if (storedByNaturalKey) {
    const issue: LoadIssue = {
      kind: 'paper_exists_without_source_key',
      paperId: storedByNaturalKey.id,
    };
    return { kind: 'blocked', sourceKey, issues: [issue] };
  }
  if (!validation.ok) return { kind: 'blocked', sourceKey, issues: validation.issues };

  const questions: LoadQuestion[] = [];
  const alreadyInBank: AlreadyInBank[] = [];
  validation.questions.forEach((question, index) => {
    const number = question.number ?? index + 1;
    const contentHash = input.hashes.get(number);
    if (contentHash === undefined) throw new Error(`missing content hash for question ${number}`);
    const existing = input.existingHashes.get(contentHash);
    if (existing) {
      alreadyInBank.push({
        number,
        existingSourceKey: existing.sourceKey,
        existingNumber: existing.number,
      });
      return;
    }
    const outdatedAt = question.outdated ? calendarDayStart(question.outdated.markedOn) : null;
    questions.push({ ...question, contentHash, outdatedAt });
  });

  if (questions.length === 0) {
    return { kind: 'nothing_to_load', sourceKey, alreadyInBank, skipped: batch.skipped };
  }

  const loaded = new Set(questions.map((question) => question.number));
  return {
    kind: 'ready',
    sourceKey,
    paper: batch.paper,
    questions,
    alreadyInBank,
    skipped: batch.skipped,
    warnings: validation.warnings,
    lowConfidence: input.lowConfidence.filter((item) => loaded.has(item.number)),
  };
}

export function describeLoadIssue(issue: LoadIssue): string {
  switch (issue.kind) {
    case 'missing_official_source':
      return `Prova ${issue.sourceKey}: falta o link oficial do caderno.`;
    case 'unofficial_source':
      return `O link do caderno aponta para ${issue.host}, que não é fonte oficial.`;
    case 'unclassified':
      return `Questão ${issue.number}: sem assunto; classifique antes de carregar.`;
    case 'needs_manual_check':
      return `Questão ${issue.number}: marcada para conferência manual (\`needs_manual_check\`).`;
    case 'paper_exists_without_source_key':
      return 'Já existe uma prova com a mesma banca, órgão, ano e cargo, sem este identificador de arquivo.';
    case 'general_topic':
      return `Questão ${issue.questionNumber}: mistura assunto geral (\`${issue.topicId}\`) com assunto técnico.`;
    case 'unknown_exam_board':
      return 'name' in issue
        ? `Banca desconhecida: "${issue.name}".`
        : 'A banca informada não existe.';
    default:
      return describeIssue(issue);
  }
}
