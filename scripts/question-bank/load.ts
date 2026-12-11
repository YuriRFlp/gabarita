// Loads exam paper files into the question bank (SPEC-022). Never prints statement, option or base text.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseExamPaperFile } from '../../src/modules/questions/actions/exam-paper-file-schema.ts';
import { toPaperRow, toQuestionRows } from '../../src/modules/questions/data/import-batch.ts';
import { formatContentHash } from '../../src/modules/questions/domain/content-hash.ts';
import { examPaperToBatch } from '../../src/modules/questions/domain/exam-paper-file.ts';
import { describeWarning } from '../../src/modules/questions/domain/import-messages.ts';
import { validatePaperBatch } from '../../src/modules/questions/domain/import-validation.ts';
import {
  describeLoadIssue,
  planPaperLoad,
  type AlreadyInBank,
  type ExistingQuestionRef,
  type PaperLoadPlan,
} from '../../src/modules/questions/domain/load-plan.ts';
import type {
  ImportContext,
  SkipReason,
} from '../../src/modules/questions/domain/question-types.ts';
import {
  readLinkedProjectRef,
  readPoolerUrl,
  requireDbPassword,
  scrubSecret,
} from '../remote-env.ts';
import type { LoadTarget, TargetOptions } from './load-target.ts';

const USAGE =
  'Uso: npm run questions:load -- --bank <pasta do banco> [--paper <id>]… [--check] [--remote]';
/** Supabase's public root certificate, downloaded once from the dashboard (see the runbook). */
export const CA_PATH = 'supabase/prod-ca-2021.crt';

export type LoadArgs = { bank: string; papers: string[]; check: boolean; remote: boolean };

export function parseLoadArgs(args: readonly string[]): LoadArgs | null {
  const parsed: LoadArgs = { bank: '', papers: [], check: false, remote: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--check') parsed.check = true;
    else if (arg === '--remote') parsed.remote = true;
    else if (arg === '--bank' || arg === '--paper') {
      const value = args[(index += 1)];
      if (!value || value.startsWith('--')) return null;
      if (arg === '--bank') parsed.bank = value;
      else parsed.papers.push(value);
    } else return null;
  }
  return parsed.bank === '' ? null : parsed;
}

type BankFile = { fileName: string; raw: string };

export type LoadDeps = {
  args: readonly string[];
  repoRoot: string;
  env: Record<string, string | undefined>;
  now: Date;
  readBank: (dir: string) => Promise<ReadonlyArray<BankFile>>;
  isVersioned: (path: string) => Promise<boolean>;
  linkedRef: () => Promise<string | null>;
  poolerUrl: () => Promise<string | null>;
  rootCertificate: () => Promise<string | null>;
  openTarget: (options: TargetOptions) => Promise<LoadTarget>;
  sha256Hex: (text: string) => Promise<string>;
  confirm: (prompt: string) => Promise<string>;
  log: (line: string) => void;
};

type Planned = {
  id: string;
  heading: string | null;
  plan: PaperLoadPlan | { kind: 'unreadable'; messages: ReadonlyArray<string> };
};

const SKIP_LABELS: Record<SkipReason, string> = {
  figure: 'dependem de figura',
  general_topic: 'de assunto geral',
  other: 'outro motivo',
};

const STATUS_LABELS = { final: 'definitivo', preliminary: 'preliminar' } as const;

async function planFile(
  file: BankFile,
  ctx: ImportContext,
  target: LoadTarget,
  deps: LoadDeps,
  planned: Map<string, ExistingQuestionRef>,
): Promise<Planned> {
  const id = file.fileName.replace(/\.json$/, '');
  const parsed = parseExamPaperFile(file.raw);
  if (!parsed.ok) {
    return { id, heading: null, plan: { kind: 'unreadable', messages: parsed.messages } };
  }
  const paper = parsed.file;
  const sourceKey = paper.id;
  const heading = `${paper.examBoard}, ${paper.court} ${paper.year}, ${paper.specialty ?? paper.position}`;

  // A stored paper is skipped before any validation: the file may have moved on since the load.
  const storedBySourceKey = await target.findPaperBySourceKey(sourceKey);
  if (storedBySourceKey) {
    const plan: PaperLoadPlan = {
      kind: 'already_loaded',
      sourceKey,
      loadedAt: storedBySourceKey.createdAt,
    };
    return { id, heading, plan };
  }

  const converted = examPaperToBatch(paper, ctx);
  if (!converted.ok) {
    return { id, heading, plan: { kind: 'blocked', sourceKey, issues: converted.issues } };
  }
  const { batch, lowConfidence } = converted;
  const validation = validatePaperBatch(batch, paper.questions.length, ctx, deps.now);
  const hashes = new Map<number, string>();
  if (validation.ok) {
    for (const [index, question] of validation.questions.entries()) {
      const hex = await deps.sha256Hex(question.canonicalContent);
      // Same fallback as planPaperLoad, which looks the hash up by this key.
      hashes.set(question.number ?? index + 1, formatContentHash(hex));
    }
  }
  // Questions planned for an earlier paper of this run count as already in the bank.
  const existingHashes = new Map([
    ...planned,
    ...(await target.findExistingHashes([...hashes.values()])),
  ]);
  const plan = planPaperLoad({
    sourceKey,
    batch,
    validation,
    hashes,
    storedBySourceKey: null,
    storedByNaturalKey: await target.findPaperByNaturalKey(batch.paper),
    existingHashes,
    lowConfidence,
  });
  if (plan.kind === 'ready') {
    for (const question of plan.questions) {
      planned.set(question.contentHash, { sourceKey, number: question.number });
    }
  }
  return { id, heading, plan };
}

function skippedLine(skipped: ReadonlyArray<{ reason: SkipReason }>): string | null {
  if (skipped.length === 0) return null;
  const parts = (Object.keys(SKIP_LABELS) as SkipReason[])
    .map((reason) => ({ reason, count: skipped.filter((item) => item.reason === reason).length }))
    .filter(({ count }) => count > 0)
    .map(({ reason, count }) => `${count} ${SKIP_LABELS[reason]}`);
  return `  Puladas: ${parts.join(', ')}.`;
}

function alreadyInBankLines(items: ReadonlyArray<AlreadyInBank>): string[] {
  return items.map(
    (item) =>
      `  Já no banco: questão ${item.number} (prova ${item.existingSourceKey ?? 'sem identificador'}, questão ${item.existingNumber ?? '?'}).`,
  );
}

export function summarize({ id, heading, plan }: Planned): string[] {
  const lines = ['', heading ? `${id} — ${heading}` : id];
  const push = (line: string | null) => {
    if (line) lines.push(line);
  };
  switch (plan.kind) {
    case 'unreadable':
      lines.push('  Bloqueada: o arquivo não está no formato 1.1.');
      lines.push(...plan.messages.map((message) => `  - ${message}`));
      break;
    case 'already_loaded':
      lines.push(
        `  Já carregada em ${plan.loadedAt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.`,
      );
      break;
    case 'blocked':
      lines.push('  Bloqueada:');
      lines.push(...plan.issues.map((issue) => `  - ${describeLoadIssue(issue)}`));
      break;
    case 'nothing_to_load':
      lines.push('  Nada a carregar.');
      lines.push(...alreadyInBankLines(plan.alreadyInBank));
      push(skippedLine(plan.skipped));
      break;
    case 'ready': {
      const annulled = plan.questions.filter((question) => question.annulled).length;
      const outdated = plan.questions.filter((question) => question.outdated !== null).length;
      lines.push(
        `  Carregar: ${plan.questions.length} questões (${annulled} anuladas, ${outdated} desatualizadas); gabarito ${STATUS_LABELS[plan.paper.answerKeyStatus]}.`,
      );
      push(skippedLine(plan.skipped));
      lines.push(...alreadyInBankLines(plan.alreadyInBank));
      lines.push(...plan.warnings.map((warning) => `  Aviso: ${describeWarning(warning)}`));
      if (plan.lowConfidence.length > 0) {
        const items = plan.lowConfidence.map((item) => `${item.number} (${item.topicId})`);
        lines.push(`  Conferir classificação: ${items.join(', ')}.`);
      }
      break;
    }
  }
  return lines;
}

async function connectionOptions(
  args: LoadArgs,
  deps: LoadDeps,
): Promise<{ options: TargetOptions; ref: string | null } | null> {
  if (!args.remote) return { options: { kind: 'local', readOnly: args.check }, ref: null };
  const password = requireDbPassword(deps.env);
  if (!password.ok) {
    deps.log(password.message);
    return null;
  }
  const ref = await deps.linkedRef();
  const poolerUrl = await deps.poolerUrl();
  if (ref === null || poolerUrl === null) {
    deps.log(
      'Nenhum projeto Supabase está ligado. Rode `npm run db:link -- <identificador>` primeiro.',
    );
    return null;
  }
  const ca = await deps.rootCertificate();
  if (ca === null) {
    deps.log(
      `Falta o certificado do Supabase em ${CA_PATH}. Baixe em Database Settings, SSL Configuration (ver o runbook de carga).`,
    );
    return null;
  }
  const options: TargetOptions = {
    kind: 'remote',
    poolerUrl,
    password: deps.env.SUPABASE_DB_PASSWORD ?? '',
    ca,
    readOnly: args.check,
  };
  return { options, ref };
}

async function run(args: LoadArgs, files: ReadonlyArray<BankFile>, deps: LoadDeps): Promise<0 | 1> {
  const connection = await connectionOptions(args, deps);
  if (!connection) return 1;
  const target = await deps.openTarget(connection.options);
  try {
    const ctx = await target.readCatalog();
    const plannedHashes = new Map<string, ExistingQuestionRef>();
    const planned: Planned[] = [];
    for (const file of files) {
      const entry = await planFile(file, ctx, target, deps, plannedHashes);
      planned.push(entry);
      for (const line of summarize(entry)) deps.log(line);
    }

    const ready = planned.flatMap(({ plan }) => (plan.kind === 'ready' ? [plan] : []));
    const blocked = planned.filter(
      ({ plan }) => plan.kind === 'blocked' || plan.kind === 'unreadable',
    ).length;
    const total = ready.reduce((sum, plan) => sum + plan.questions.length, 0);
    deps.log('');
    if (args.check) {
      deps.log(
        `Conferência: ${ready.length} provas a carregar, ${total} questões; ${blocked} bloqueadas. Nada foi gravado.`,
      );
      return blocked > 0 ? 1 : 0;
    }
    if (ready.length === 0) {
      deps.log(`Nada a gravar; ${blocked} bloqueadas.`);
      return blocked > 0 ? 1 : 0;
    }
    if (connection.ref !== null) {
      deps.log(`Alvo: produção (${connection.ref}). Fez o backup de hoje (\`npm run backup\`)?`);
      const answer = await deps.confirm(
        `Para gravar ${ready.length} provas, digite o identificador do projeto (${connection.ref}): `,
      );
      if (answer.trim() !== connection.ref) {
        deps.log('Confirmação diferente do identificador do projeto. Nada foi gravado.');
        return 1;
      }
    }

    let loadedPapers = 0;
    let loadedQuestions = 0;
    for (const plan of ready) {
      const questions = plan.questions.map((question) => ({
        ...question,
        source: 'past_paper' as const,
        examBoardId: plan.paper.examBoardId,
        commentarySource: null,
      }));
      const result = await target.loadPaper(
        toPaperRow(plan.paper, plan.sourceKey),
        toQuestionRows(questions),
      );
      if (!result.ok) {
        deps.log(`Falha em ${plan.sourceKey}: ${result.message}. Nada desta prova foi gravado.`);
        deps.log(`Antes da falha: ${loadedPapers} provas, ${loadedQuestions} questões gravadas.`);
        return 1;
      }
      loadedPapers += 1;
      loadedQuestions += result.loadedCount;
      deps.log(`Carregada: ${plan.sourceKey} (${result.loadedCount} questões).`);
    }
    deps.log(
      `${loadedPapers} provas carregadas, ${loadedQuestions} questões gravadas; ${blocked} bloqueadas.`,
    );
    return blocked > 0 ? 1 : 0;
  } finally {
    await target.close();
  }
}

export async function loadQuestionBank(deps: LoadDeps): Promise<0 | 1> {
  const args = parseLoadArgs(deps.args);
  if (!args) {
    deps.log(USAGE);
    return 1;
  }
  const bank = resolve(deps.repoRoot, args.bank);
  if (await deps.isVersioned(join(bank, 'papers', 'paper.json'))) {
    deps.log(`Recusado: ${bank} é uma pasta versionada no repositório público (ADR-025).`);
    return 1;
  }
  let files: ReadonlyArray<BankFile>;
  try {
    files = await deps.readBank(bank);
  } catch {
    deps.log(`Pasta ${join(bank, 'papers')} não encontrada. ${USAGE}`);
    return 1;
  }
  const ids = files.map((file) => file.fileName.replace(/\.json$/, ''));
  const unknown = args.papers.filter((id) => !ids.includes(id));
  if (unknown.length > 0) {
    deps.log(`Prova não encontrada: ${unknown.join(', ')}. Disponíveis: ${ids.join(', ')}.`);
    return 1;
  }
  const selected = args.papers.length
    ? files.filter((file) => args.papers.includes(file.fileName.replace(/\.json$/, '')))
    : files;
  try {
    return await run(args, selected, deps);
  } catch (error) {
    // Only the message: a driver error object can carry the connection settings.
    const message = error instanceof Error ? error.message : 'erro desconhecido';
    deps.log(`Falha: ${scrubSecret(message, deps.env)}`);
    return 1;
  }
}

export async function readBankFiles(dir: string): Promise<BankFile[]> {
  const papersDir = join(dir, 'papers');
  const names = (await readdir(papersDir)).filter((file) => file.endsWith('.json')).sort();
  return Promise.all(
    names.map(async (fileName) => ({
      fileName,
      raw: await readFile(join(papersDir, fileName), 'utf8'),
    })),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { runCommand } = await import('../command-runner.ts');
  const { createIsVersioned } = await import('./bank-path.ts');
  const { openLoadTarget } = await import('./load-target.ts');
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    process.exitCode = await loadQuestionBank({
      args: process.argv.slice(2),
      repoRoot,
      env: process.env,
      now: new Date(),
      readBank: readBankFiles,
      isVersioned: createIsVersioned(repoRoot, runCommand),
      linkedRef: () => readLinkedProjectRef(repoRoot),
      poolerUrl: () => readPoolerUrl(repoRoot),
      rootCertificate: () => readFile(join(repoRoot, CA_PATH), 'utf8').catch(() => null),
      openTarget: openLoadTarget,
      sha256Hex: async (text) => createHash('sha256').update(text).digest('hex'),
      confirm: (prompt) => readline.question(prompt),
      log: (line) => console.log(line),
    });
  } finally {
    readline.close();
  }
}
