import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = 'Uso: npm run bank:migrate-schema -- --bank <pasta do banco>';

type Json = Record<string, unknown>;

/** 1.0 → 1.1: only adds the new fields, empty, and never rewrites a file that is already 1.1. */
export function migratePaper(paper: Json): Json | null {
  if (paper.schema_version !== '1.0' || !Array.isArray(paper.questions)) return null;
  return {
    ...paper,
    schema_version: '1.1',
    agency_kind: 'court',
    questions: paper.questions.map((question: Json) => ({
      ...question,
      topics: [],
      needs_manual_check: null,
      outdated: null,
    })),
  };
}

export type MigrateDeps = {
  listDir: (path: string) => Promise<readonly string[]>;
  readFile: (path: string) => Promise<string>;
  writeFile: (path: string, content: string) => Promise<void>;
  isVersioned: (path: string) => Promise<boolean>;
  log: (line: string) => void;
};

export async function migrateBank(args: readonly string[], deps: MigrateDeps): Promise<0 | 1> {
  const [flag, bank] = args;
  if (args.length !== 2 || flag !== '--bank' || !bank || bank.startsWith('--')) {
    deps.log(USAGE);
    return 1;
  }
  const papersDir = join(resolve(bank), 'papers');
  if (await deps.isVersioned(join(papersDir, 'paper.json'))) {
    deps.log(`Recusado: ${papersDir} seria versionada no repositório público (ADR-025).`);
    return 1;
  }
  let files: string[];
  try {
    files = (await deps.listDir(papersDir)).filter((file) => file.endsWith('.json')).sort();
  } catch {
    deps.log(`Pasta ${papersDir} não encontrada. ${USAGE}`);
    return 1;
  }

  let failed = false;
  for (const file of files) {
    const path = join(papersDir, file);
    let paper: Json;
    try {
      paper = JSON.parse(await deps.readFile(path)) as Json;
    } catch {
      deps.log(`${file}: não é um JSON legível.`);
      failed = true;
      continue;
    }
    const migrated = migratePaper(paper);
    if (migrated === null) {
      deps.log(`${file}: sem mudança.`);
      continue;
    }
    await deps.writeFile(path, `${JSON.stringify(migrated, null, 2)}\n`);
    deps.log(`${file}: convertido para 1.1.`);
  }
  return failed ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { runCommand } = await import('../command-runner.ts');
  const { createIsVersioned } = await import('./bank-path.ts');
  process.exitCode = await migrateBank(process.argv.slice(2), {
    listDir: (path) => readdir(path),
    readFile: (path) => readFile(path, 'utf8'),
    writeFile: (path, content) => writeFile(path, content, 'utf8'),
    isVersioned: createIsVersioned(fileURLToPath(new URL('../..', import.meta.url)), runCommand),
    log: console.log,
  });
}
