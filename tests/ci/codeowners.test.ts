import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OWNER = '@YuriRFlp';
// The commands that deploy.yml will call; today they run by hand. questions:load and owner:targets
// also reach the remote database and do import src/: SPEC-025 § 3 leaves them out, § 7 has the risk.
const PRODUCTION_COMMANDS = ['db:push', 'db:test:remote', 'backup', 'check:prod'];

type Rule = { path: string; owners: string[] };

function parseCodeowners(text: string): Rule[] {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    .map((line) => {
      const [path = '', ...owners] = line.trim().split(/\s+/);
      // Only what this test can evaluate as GitHub does: rooted paths, no wildcard.
      if (!/^\/[\w./-]+$/.test(path)) throw new Error(`Unsupported pattern: ${path}`);
      return { path, owners };
    });
}

const rules = parseCodeowners(readFileSync(join(ROOT, '.github/CODEOWNERS'), 'utf8'));

function ownersOf(file: string, from: readonly Rule[] = rules): string[] {
  const path = `/${file}`;
  const matches = (rule: Rule) =>
    rule.path.endsWith('/') ? path.startsWith(rule.path) : path === rule.path;
  return from.findLast(matches)?.owners ?? [];
}

const packageSchema = z.object({
  scripts: z.record(z.string(), z.string()),
  dependencies: z.record(z.string(), z.string()),
  devDependencies: z.record(z.string(), z.string()),
});
const { scripts, dependencies, devDependencies } = packageSchema.parse(
  JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')),
);

const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|sh|py)\b/;
const OTHER_LAUNCHERS = /^(?:.*\/)?(?:npx|tsx|ts-node|bun|deno|bash|sh|zsh|source|eval|python3?)$/;

/** Local files a command runs. Throws on the known forms that it cannot follow, not on every one. */
function entryPoints(command: string): string[] {
  const parts = command.replace(/\\\n/g, ' ').split(/&&|\|\||\$\(|[;|&\n()`]/);
  return parts.flatMap((part) => {
    const words = part
      .replace(/["']/g, '')
      .split(/\s+/)
      .filter((word) => word !== '');
    const unknown = () => new Error(`Cannot tell what this runs: ${part.trim()}`);
    if (words.includes('npm')) {
      if (words[0] !== 'npm') throw unknown();
      if (words[1] === 'ci') return [];
      const name = words.slice(2).find((word) => word !== '-s' && word !== '--silent') ?? '';
      const script = scripts[name];
      if (words[1] !== 'run' || script === undefined) throw unknown();
      const hooks = [scripts[`pre${name}`], scripts[`post${name}`]];
      return [script, ...hooks].flatMap((line) => (line === undefined ? [] : entryPoints(line)));
    }
    if (words[0] === 'node') {
      const file = words.slice(1).find((word) => !word.startsWith('-')) ?? '';
      const others = words.filter((word) => word !== file);
      if (!SOURCE_FILE.test(file) || others.some((word) => SOURCE_FILE.test(word))) throw unknown();
      return [file];
    }
    const runsCode = (word: string) =>
      /^(?:.*\/)?node$/.test(word) || OTHER_LAUNCHERS.test(word) || SOURCE_FILE.test(word);
    if (words.some(runsCode)) throw unknown();
    return [];
  });
}

/** What a file imports. Throws on a computed import or a worker; createRequire and fork go unseen. */
function importsOf(file: string, text: string): string[] {
  if (file.endsWith('.json')) return [];
  const found: string[] = [];
  const add = (node: ts.Node | undefined) => {
    if (node === undefined || !ts.isStringLiteralLike(node)) {
      throw new Error(`Cannot tell what ${file} imports`);
    }
    found.push(node.text);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) add(node.moduleSpecifier);
    else if (ts.isExportDeclaration(node) && node.moduleSpecifier) add(node.moduleSpecifier);
    else if (ts.isExternalModuleReference(node)) add(node.expression);
    else if (ts.isImportTypeNode(node)) {
      add(ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined);
    } else if (ts.isCallExpression(node)) {
      const { expression } = node;
      const isRequire = ts.isIdentifier(expression) && expression.text === 'require';
      if (expression.kind === ts.SyntaxKind.ImportKeyword || isRequire) add(node.arguments[0]);
    } else if (ts.isNewExpression(node) && /\bWorker$/.test(node.expression.getText())) {
      add(undefined);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true));
  return found;
}

const isPackage = (name: string) =>
  name.startsWith('node:') ||
  Object.keys({ ...dependencies, ...devDependencies }).some(
    (known) => name === known || name.startsWith(`${known}/`),
  );

/** Every local file reached from the entries; `read` answers null when the file does not exist. */
function reachedFiles(
  entries: readonly string[],
  read: (file: string) => string | null,
): Set<string> {
  const seen = new Set<string>();
  const queue = [...entries];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (seen.has(file)) continue;
    const text = read(file);
    if (text === null) throw new Error(`Cannot follow ${file}`);
    seen.add(file);
    for (const name of importsOf(file, text)) {
      if (name.startsWith('@/')) queue.push(`src/${name.slice(2)}`);
      else if (name.startsWith('.')) queue.push(relative(ROOT, resolve(ROOT, dirname(file), name)));
      else if (!isPackage(name)) throw new Error(`Cannot follow ${name}, imported by ${file}`);
    }
  }
  return seen;
}

const workflowSchema = z.object({
  jobs: z.record(
    z.string(),
    z.object({
      steps: z.array(
        z.object({
          run: z.string().optional(),
          uses: z.string().optional(),
          shell: z.string().optional(),
        }),
      ),
    }),
  ),
});

const readRepoFile = (file: string) => {
  const path = join(ROOT, file);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
};

const unprotected = (files: Iterable<string>) =>
  [...files].filter((file) => file.startsWith('src/') || !ownersOf(file).includes(OWNER));

describe('SPEC-025 § 5.2 — CODEOWNERS', () => {
  it('gives the owner every path that runs with privilege, and only the seed is free', () => {
    expect(rules).toEqual([
      ...[
        '/.github/',
        '/.claude/',
        '/scripts/',
        '/tests/ci/',
        '/package.json',
        '/package-lock.json',
        '/.npmrc',
        '/.nvmrc',
        '/vercel.json',
        '/next.config.ts',
        '/supabase/',
      ].map((path) => ({ path, owners: [OWNER] })),
      { path: '/supabase/seed.sql', owners: [] },
    ]);
  });

  it.each(rules.map((rule) => rule.path))('%s exists', (path) => {
    expect(existsSync(join(ROOT, path))).toBe(true);
  });

  it.each([
    '.github/CODEOWNERS',
    '.github/workflows/ci.yml',
    'supabase/migrations/20991231000000_new.sql',
    'supabase/tests/rls.test.sql',
    'supabase/config.toml',
    'supabase/seed.sql.bak',
  ])('%s needs the owner', (file) => {
    expect(ownersOf(file)).toEqual([OWNER]);
  });

  it.each([
    'supabase/seed.sql',
    'src/app/layout.tsx',
    'docs/README.md',
    'tests/e2e/support/axe.ts',
  ])('%s does not need the owner', (file) => {
    expect(ownersOf(file)).toEqual([]);
  });
});

describe('SPEC-025 CA-7 — code that runs with production credentials', () => {
  it.each(PRODUCTION_COMMANDS)('npm run %s reaches only owned files', (command) => {
    const entries = entryPoints(`npm run ${command}`);

    expect(entries).toHaveLength(1);
    expect(unprotected(reachedFiles(entries, readRepoFile))).toEqual([]);
  });

  it('follows the real imports', () => {
    expect([...reachedFiles(['scripts/backup-db.ts'], readRepoFile)]).toEqual(
      expect.arrayContaining(['scripts/remote-env.ts', 'scripts/push-migrations.ts']),
    );
    expect(reachedFiles(['scripts/check-production.ts'], readRepoFile)).toContain('next.config.ts');
  });

  it.each([
    ['an import', "import { x } from '../src/shared/x.ts';"],
    ['a type import', "import type { X } from '../src/shared/x.ts';"],
    ['a re-export', "export * from '../src/shared/x.ts';"],
    ['a dynamic import', "await import('../src/shared/x.ts');"],
    ['the alias', "import '@/shared/x.ts';"],
    ['a require', "require('../src/shared/x.ts');"],
    [
      'an import after a regex with a backtick',
      "/`/.test(''); await import('../src/shared/x.ts');",
    ],
  ])('finds a file of src behind %s, even two levels down', (_case, line) => {
    const files: Record<string, string> = {
      'scripts/a.ts': "import './b.ts';",
      'scripts/b.ts': line,
      'src/shared/x.ts': '',
    };

    const reached = reachedFiles(['scripts/a.ts'], (file) => files[file] ?? null);

    expect(unprotected(reached)).toEqual(['src/shared/x.ts']);
  });

  it('fails on an import that it cannot follow', () => {
    const read = (file: string) => (file === 'scripts/a.ts' ? "import './gone.ts';" : null);

    expect(() => reachedFiles(['scripts/a.ts'], read)).toThrow('Cannot follow scripts/gone.ts');
  });

  it.each([
    ['a computed import', 'await import(name);'],
    ['a worker', "new Worker(new URL('../src/x.ts', import.meta.url));"],
    ['an unknown alias', "import '#shared/x.ts';"],
    ['a package that is not declared', "import 'left-pad';"],
  ])('fails on %s', (_case, line) => {
    expect(() => reachedFiles(['scripts/a.ts'], () => line)).toThrow(/^Cannot (tell|follow)/);
  });

  it.each([
    ['node scripts/release-plan.ts', ['scripts/release-plan.ts']],
    ['node --test-only scripts/release-plan.ts --x', ['scripts/release-plan.ts']],
    ['npm ci && npm run db:push -- --yes', ['scripts/push-migrations.ts']],
    ['npm run -s backup', ['scripts/backup-db.ts']],
    ['npm ci --ignore-scripts', []],
    ['node "scripts/x.ts"', ['scripts/x.ts']],
    ['node \\\n  scripts/x.ts', ['scripts/x.ts']],
    ['plan="$(node scripts/x.ts)"', ['scripts/x.ts']],
    ['npm run "backup"', ['scripts/backup-db.ts']],
    ['git checkout --detach "$SHA"', []],
  ])('finds the entry points of "%s"', (command, expected) => {
    expect(entryPoints(command)).toEqual(expected);
  });

  it.each([
    'node --env-file .env scripts/x.ts',
    'node --import=./src/x.ts scripts/y.ts',
    'node -e "process.exit()"',
    'PORT=1 node scripts/x.ts',
    'npx tsx src/x.ts',
    'bash scripts/x.sh',
    './scripts/x.sh',
    'npm --prefix . run backup',
    'npm run gone',
  ])('fails on "%s", which it cannot follow', (command) => {
    expect(() => entryPoints(command)).toThrow('Cannot tell what this runs');
  });

  it('every workflow that runs after the merge, deploy.yml included, reaches only owned files', () => {
    const directory = join(ROOT, '.github/workflows');
    const others = readdirSync(directory).filter((name) => name !== 'ci.yml');
    const steps = others.flatMap((name) =>
      Object.values(
        workflowSchema.parse(parse(readFileSync(join(directory, name), 'utf8'))).jobs,
      ).flatMap((job) => job.steps),
    );
    const entries = steps.flatMap((step) => entryPoints(step.run ?? ''));

    expect(steps.filter((step) => step.uses?.startsWith('.') || step.shell)).toEqual([]);

    expect(entries).toEqual(
      expect.arrayContaining(['scripts/check-production.ts', 'scripts/report-failure.ts']),
    );
    expect(unprotected(reachedFiles(entries, readRepoFile))).toEqual([]);
  });
});
