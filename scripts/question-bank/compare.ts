// Content guard of the exam-extractor skill (SPEC-016). Prints paths only, never exam text (ADR-025).
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const USAGE =
  'Uso: npm run bank:compare -- --bank <pasta do banco> --paper <id> --before <arquivo> --mode classify|verify';

export type CompareMode = 'classify' | 'verify';

// Path patterns over the raw 1.1 JSON; [*] matches any index. `notes` only accepts appended lines.
export const ALLOWED_CHANGES: Readonly<Record<CompareMode, ReadonlyArray<string>>> = {
  classify: ['questions[*].topics', 'questions[*].needs_manual_check', 'notes[+]'],
  verify: [
    'sources',
    'answer_key',
    'questions[*].answer',
    'questions[*].answer_changed_from',
    'questions[*].status',
    'questions[*].status_note',
    'questions[*].needs_manual_check',
    'notes[+]',
  ],
};

export type CompareResult =
  { ok: true; changed: ReadonlyArray<string> } | { ok: false; forbidden: ReadonlyArray<string> };

type Json = Record<string, unknown>;
type Change = { path: string; allowed: boolean };

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function diff(before: unknown, after: unknown, path: string, mode: CompareMode): Change[] {
  if (isDeepStrictEqual(before, after)) return [];
  const pattern = path.replace(/\[\d+\]/g, '[*]');
  if (pattern === 'notes') return diffNotes(before, after);
  // The mark blocks the load, so the skill may raise it or add to it but never clear it.
  if (pattern === 'questions[*].needs_manual_check' && !extendsMark(before, after)) {
    return [{ path, allowed: false }];
  }
  if (ALLOWED_CHANGES[mode].includes(pattern)) return [{ path, allowed: true }];
  // Lists are matched by position, so a removed or reordered question shows up as forbidden.
  if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    return before.flatMap((item, index) => diff(item, after[index], `${path}[${index}]`, mode));
  }
  if (isObject(before) && isObject(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
    return keys.flatMap((key) => {
      // A literal key such as "questions[0].topics" would pass for an allowed path.
      if (/[.[\]]/.test(key))
        return [{ path: `${path || '(arquivo)'}: chave inválida`, allowed: false }];
      return diff(before[key], after[key], path === '' ? key : `${path}.${key}`, mode);
    });
  }
  return [{ path: path || '(arquivo)', allowed: false }];
}

function extendsMark(before: unknown, after: unknown): boolean {
  if (typeof after !== 'string' || after.trim() === '') return false;
  return (before ?? null) === null || (typeof before === 'string' && after.startsWith(before));
}

const NOTE_MODES: Readonly<Record<CompareMode, string>> = {
  classify: 'classificar',
  verify: 'conferir',
};

/** Without its trace line the run is incomplete, or `before` was copied after the edit. */
function hasSkillNote(before: unknown, after: unknown, mode: CompareMode): boolean {
  const notesOf = (paper: unknown) =>
    isObject(paper) && Array.isArray(paper.notes) ? paper.notes : [];
  const line = new RegExp(
    `^exam-extractor \\d+\\.\\d+\\.\\d+ · ${NOTE_MODES[mode]} · \\d{4}-\\d{2}-\\d{2}$`,
  );
  return notesOf(after)
    .slice(notesOf(before).length)
    .some((note) => typeof note === 'string' && line.test(note));
}

function diffNotes(before: unknown, after: unknown): Change[] {
  const old = before ?? [];
  const appended =
    Array.isArray(old) &&
    Array.isArray(after) &&
    after.length > old.length &&
    isDeepStrictEqual(old, after.slice(0, old.length));
  if (!appended) return [{ path: 'notes', allowed: false }];
  return after
    .slice(old.length)
    .map((_, index) => ({ path: `notes[${old.length + index}]`, allowed: true }));
}

export function comparePaperContent(
  before: unknown,
  after: unknown,
  mode: CompareMode,
): CompareResult {
  const changes = diff(before, after, '', mode);
  const forbidden = changes.filter((change) => !change.allowed).map((change) => change.path);
  if (!hasSkillNote(before, after, mode)) forbidden.push('notes: falta a linha da skill');
  return forbidden.length > 0
    ? { ok: false, forbidden }
    : { ok: true, changed: changes.map((change) => change.path) };
}

type CompareArgs = { bank: string; paper: string; before: string; mode: CompareMode };

function parseCompareArgs(args: readonly string[]): CompareArgs | null {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index] ?? '';
    const value = args[index + 1];
    if (!['--bank', '--paper', '--before', '--mode'].includes(flag)) return null;
    if (!value || value.startsWith('--')) return null;
    values.set(flag, value);
  }
  const bank = values.get('--bank');
  const paper = values.get('--paper');
  const before = values.get('--before');
  const mode = values.get('--mode');
  if (!bank || !paper || !before || (mode !== 'classify' && mode !== 'verify')) return null;
  return { bank, paper, before, mode };
}

export type CompareDeps = {
  args: readonly string[];
  repoRoot: string;
  isVersioned: (path: string) => Promise<boolean>;
  listPapers: (bank: string) => Promise<ReadonlyArray<string>>;
  readFile: (path: string) => Promise<string>;
  log: (line: string) => void;
};

export async function compareBankPaper(deps: CompareDeps): Promise<0 | 1> {
  const args = parseCompareArgs(deps.args);
  if (!args) {
    deps.log(USAGE);
    return 1;
  }
  const bank = resolve(deps.repoRoot, args.bank);
  if (await deps.isVersioned(join(bank, 'papers', 'paper.json'))) {
    deps.log(`Recusado: ${bank} é uma pasta versionada no repositório público (ADR-025).`);
    return 1;
  }
  let ids: ReadonlyArray<string>;
  try {
    ids = await deps.listPapers(bank);
  } catch {
    deps.log(`Pasta ${join(bank, 'papers')} não encontrada. ${USAGE}`);
    return 1;
  }
  if (!ids.includes(args.paper)) {
    deps.log(`Prova não encontrada: ${args.paper}. Disponíveis: ${ids.join(', ')}.`);
    return 1;
  }
  const contents: unknown[] = [];
  const paths = [resolve(deps.repoRoot, args.before), join(bank, 'papers', `${args.paper}.json`)];
  if (paths[0] === paths[1]) {
    deps.log('--before precisa ser a cópia feita antes da edição, não o próprio arquivo da prova.');
    return 1;
  }
  for (const path of paths) {
    try {
      contents.push(JSON.parse(await deps.readFile(path)));
    } catch {
      // The parser message quotes the file, so only its name is reported.
      deps.log(`Não foi possível ler ${path} como JSON.`);
      return 1;
    }
  }
  const result = comparePaperContent(contents[0], contents[1], args.mode);
  if (result.ok) {
    deps.log(`Só mudaram campos permitidos: ${result.changed.length}`);
    for (const path of result.changed) deps.log(`  Permitido: ${path}`);
    return 0;
  }
  deps.log(`Mudanças fora do permitido no modo ${args.mode}: ${result.forbidden.length}`);
  for (const path of result.forbidden) deps.log(`  Proibido: ${path}`);
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { runCommand } = await import('../command-runner.ts');
  const { createIsVersioned } = await import('./bank-path.ts');
  const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
  process.exitCode = await compareBankPaper({
    args: process.argv.slice(2),
    repoRoot,
    isVersioned: createIsVersioned(repoRoot, runCommand),
    listPapers: async (bank) =>
      (await readdir(join(bank, 'papers')))
        .filter((file) => file.endsWith('.json'))
        .map((file) => file.slice(0, -'.json'.length))
        .sort(),
    readFile: (path) => readFile(path, 'utf8'),
    log: console.log,
  });
}
