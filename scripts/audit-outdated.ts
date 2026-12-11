import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  OUTDATED_PATTERNS,
  findOutdatedCandidates,
  type OutdatedCandidate,
} from '../src/modules/questions/domain/outdated.ts';
import type { CommandRunner } from './command-runner.ts';

export const USAGE =
  'Uso: npm run bank:audit-outdated -- --bank <pasta do banco de questões> (ex.: data/question-bank, fora do Git).';

const REPORT_FILE = join('reports', 'outdated-candidates.md');

// Only what the audit reads; the paper file has many more fields (SPEC-016), kept out on purpose.
const paperFileSchema = z.object({
  id: z.string().min(1),
  year: z.number().int(),
  stimuli: z
    .array(z.object({ id: z.string(), title: z.string().nullish(), text: z.string() }))
    .nullish(),
  questions: z.array(
    z.object({
      number: z.number().int(),
      stimulus_id: z.string().nullish(),
      command: z.string().nullish(),
      statement: z.string(),
      options: z.array(z.object({ key: z.string(), text: z.string() })).nullish(),
    }),
  ),
});
type PaperFile = z.infer<typeof paperFileSchema>;

export type AuditDeps = {
  listDir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<string>;
  writeFile: (path: string, content: string) => Promise<void>;
  mkdir: (path: string) => Promise<void>;
  /** True when the path would be committed: inside the repository and not ignored by Git. */
  isVersioned: (path: string) => Promise<boolean>;
  log: (line: string) => void;
  now: Date;
};

export type AuditResult =
  | { ok: true; reportPath: string; candidates: number; papers: number }
  | { ok: false; reason: string };

export function parseAuditArgs(
  argv: ReadonlyArray<string>,
): { ok: true; bank: string } | { ok: false } {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg.startsWith('--bank=') && arg.length > '--bank='.length) {
      return { ok: true, bank: arg.slice('--bank='.length) };
    }
    const next = argv[index + 1];
    if (arg === '--bank' && next && !next.startsWith('--')) return { ok: true, bank: next };
  }
  return { ok: false };
}

/** Stimulus (title and text), command, statement and options: SPEC-006 § 10.5. */
export function questionText(paper: PaperFile, question: PaperFile['questions'][number]): string {
  const stimulus = paper.stimuli?.find((candidate) => candidate.id === question.stimulus_id);
  return [
    stimulus?.title,
    stimulus?.text,
    question.command,
    question.statement,
    ...(question.options ?? []).map((option) => `${option.key}) ${option.text}`),
  ]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .join('\n');
}

const RELEVANCE = { high: 'alta', low: 'baixa' } as const;

function cell(text: string): string {
  return text.replace(/\|/g, '\\|');
}

export function buildReport(
  papers: ReadonlyArray<{ id: string; year: number }>,
  candidates: ReadonlyArray<OutdatedCandidate>,
  now: Date,
): string {
  const high = candidates.filter((candidate) => candidate.relevance === 'high').length;
  const lines = [
    '# Candidatas a questão desatualizada',
    '',
    `Gerado em ${now.toISOString()} por \`npm run bank:audit-outdated\` (SPEC-006 § 10). Só sugere: nada foi marcado; confirme caso a caso no detalhe da prova.`,
    '',
    `${candidates.length} candidatas em ${papers.length} provas (${high} de relevância alta, ${candidates.length - high} baixa).`,
  ];
  for (const paper of papers) {
    const own = candidates.filter((candidate) => candidate.paperId === paper.id);
    lines.push('', `## ${paper.id} (${paper.year})`, '');
    if (own.length === 0) {
      lines.push('Nenhuma candidata.');
      continue;
    }
    lines.push(
      '| Questão | Padrão | Norma antiga → substituta | Relevância | Trecho |',
      '|---|---|---|---|---|',
      ...own.map(
        (candidate) =>
          `| ${candidate.questionNumber} | \`${candidate.patternId}\` | ${cell(candidate.oldNorm)} → ${cell(candidate.replacedBy)} | ${RELEVANCE[candidate.relevance]} | ${cell(candidate.excerpt)} |`,
      ),
    );
  }
  return `${lines.join('\n')}\n`;
}

/** Reads <bank>/papers/*.json, never writes there; the report goes to <bank>/reports/ (CA-71). */
export async function auditOutdated(bank: string, deps: AuditDeps): Promise<AuditResult> {
  const reportPath = join(bank, REPORT_FILE);
  if (await deps.isVersioned(reportPath)) {
    return {
      ok: false,
      reason: `Recusado: ${reportPath} seria versionado no repositório público. Use uma pasta fora do Git (ADR-025).`,
    };
  }

  let files: string[];
  try {
    files = (await deps.listDir(join(bank, 'papers')))
      .filter((file) => file.endsWith('.json'))
      .sort();
  } catch {
    return { ok: false, reason: `Pasta ${join(bank, 'papers')} não encontrada. ${USAGE}` };
  }

  const papers: PaperFile[] = [];
  for (const file of files) {
    try {
      const parsed = paperFileSchema.safeParse(
        JSON.parse(await deps.readFile(join(bank, 'papers', file))),
      );
      if (parsed.success) papers.push(parsed.data);
      else deps.log(`Ignorado: ${file} não tem o formato de arquivo de prova.`);
    } catch {
      deps.log(`Ignorado: ${file} não é um JSON legível.`);
    }
  }

  const candidates = findOutdatedCandidates(
    papers.map((paper) => ({
      id: paper.id,
      year: paper.year,
      questions: paper.questions.map((question) => ({
        number: question.number,
        text: questionText(paper, question),
      })),
    })),
    OUTDATED_PATTERNS,
  );

  await deps.mkdir(join(bank, 'reports'));
  await deps.writeFile(reportPath, buildReport(papers, candidates, deps.now));
  const high = candidates.filter((candidate) => candidate.relevance === 'high').length;
  deps.log(
    `${candidates.length} candidatas em ${papers.length} provas (${high} de relevância alta). Relatório: ${reportPath}`,
  );
  return { ok: true, reportPath, candidates: candidates.length, papers: papers.length };
}

export function createIsVersioned(repoRoot: string, run: CommandRunner) {
  return async (path: string): Promise<boolean> => {
    const target = resolve(path);
    const fromRoot = relative(repoRoot, target);
    if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) return false;
    const ignored = await run('git', ['check-ignore', '-q', '--no-index', fromRoot], {
      cwd: repoRoot,
    });
    return ignored.code !== 0;
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = parseAuditArgs(process.argv.slice(2));
  if (!args.ok) {
    console.error(USAGE);
    process.exitCode = 2;
  } else {
    const { runCommand } = await import('./command-runner.ts');
    const repoRoot = fileURLToPath(new URL('..', import.meta.url));
    const result = await auditOutdated(resolve(args.bank), {
      listDir: (path) => readdir(path),
      readFile: (path) => readFile(path, 'utf8'),
      writeFile: (path, content) => writeFile(path, content, 'utf8'),
      mkdir: async (path) => {
        await mkdir(path, { recursive: true });
      },
      isVersioned: createIsVersioned(repoRoot, runCommand),
      log: console.log,
      now: new Date(),
    });
    if (!result.ok) {
      console.error(result.reason);
      process.exitCode = 1;
    }
  }
}
