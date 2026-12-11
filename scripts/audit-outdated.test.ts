import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { USAGE, auditOutdated, parseAuditArgs, type AuditDeps } from './audit-outdated.ts';
import type { CommandRunner } from './command-runner.ts';
import { createIsVersioned } from './question-bank/bank-path.ts';

const FIXTURES = fileURLToPath(new URL('../tests/fixtures/outdated-audit', import.meta.url));
const NOW = new Date('2026-11-30T15:00:00Z');

let bank: string;

beforeEach(async () => {
  bank = await mkdtemp(join(tmpdir(), 'gabarita-audit-'));
  await cp(FIXTURES, bank, { recursive: true });
  await writeFile(join(bank, 'papers', 'arquivo-quebrado.json'), '{ "id": "quebrado", ');
});

afterEach(async () => {
  await rm(bank, { recursive: true, force: true });
});

function deps(overrides: Partial<AuditDeps> = {}): AuditDeps {
  return {
    listDir: (path) => readdir(path),
    readFile: (path) => readFile(path, 'utf8'),
    writeFile: (path, content) => writeFile(path, content, 'utf8'),
    mkdir: async (path) => {
      await mkdir(path, { recursive: true });
    },
    isVersioned: async () => false,
    log: vi.fn(),
    now: NOW,
    ...overrides,
  };
}

async function papersHashes(): Promise<Record<string, string>> {
  const directory = join(bank, 'papers');
  const hashes: Record<string, string> = {};
  for (const file of (await readdir(directory)).sort()) {
    hashes[file] = createHash('sha256')
      .update(await readFile(join(directory, file)))
      .digest('hex');
  }
  return hashes;
}

describe('auditOutdated — CA-71', () => {
  it('writes the report per paper with question, pattern, norms, relevance and excerpt', async () => {
    const result = await auditOutdated(bank, deps());

    expect(result).toEqual({
      ok: true,
      reportPath: join(bank, 'reports', 'outdated-candidates.md'),
      candidates: 3,
      papers: 2,
    });
    const report = await readFile(join(bank, 'reports', 'outdated-candidates.md'), 'utf8');
    expect(report).toContain('3 candidatas em 2 provas (2 de relevância alta, 1 baixa).');
    expect(report).toContain('## prova-ficticia-2015 (2015)');
    expect(report).toContain(
      '| Questão | Padrão | Norma antiga → substituta | Relevância | Trecho |',
    );
    expect(report).toMatch(
      /\| 1 \| `lei_8666` \| Lei 8\.666\/1993 \(e Lei 10\.520\/2002, RDC\) → Lei 14\.133\/2021 \| alta \| /,
    );
    expect(report).toContain('| 2 | `itil_v3` | ITIL v3 / ITIL 2011 → ITIL 4 | alta |');
    expect(report).toContain('## prova-ficticia-2023 (2023)');
    expect(report).toContain('| 1 | `cobit_5` | COBIT 5 (e COBIT 4.1) → COBIT 2019 | baixa |');
    expect(report).toContain('8.666/1993 \\| cláusula fictícia');
    expect(report).not.toMatch(/\| 3 \|/);
  });

  it('keeps every excerpt within 160 characters', async () => {
    await auditOutdated(bank, deps());
    const report = await readFile(join(bank, 'reports', 'outdated-candidates.md'), 'utf8');
    const excerpts = report
      .split('\n')
      .filter((line) => /^\| \d/.test(line))
      .map((line) => line.split(' | ').at(-1)!.replace(/ \|$/, '').replace(/\\\|/g, '|'));
    expect(excerpts).toHaveLength(3);
    for (const excerpt of excerpts) expect(excerpt.length).toBeLessThanOrEqual(160);
  });

  it('prints a summary and skips files that are not paper files', async () => {
    const log = vi.fn();
    await auditOutdated(bank, deps({ log }));
    expect(log).toHaveBeenCalledWith('Ignorado: arquivo-quebrado.json não é um JSON legível.');
    expect(log).toHaveBeenCalledWith(
      'Ignorado: formato-errado.json não tem o formato de arquivo de prova.',
    );
    expect(log).toHaveBeenLastCalledWith(
      `3 candidatas em 2 provas (2 de relevância alta). Relatório: ${join(bank, 'reports', 'outdated-candidates.md')}`,
    );
  });

  it('does not change any file in papers/', async () => {
    const before = await papersHashes();
    await auditOutdated(bank, deps());
    expect(await papersHashes()).toEqual(before);
  });

  it('refuses to write a report that would be versioned in the public repository', async () => {
    const writeFileSpy = vi.fn();
    const result = await auditOutdated(
      bank,
      deps({ isVersioned: async () => true, writeFile: writeFileSpy }),
    );
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining('Recusado') });
    expect(writeFileSpy).not.toHaveBeenCalled();
  });

  it('fails with the usage when the bank has no papers folder', async () => {
    const result = await auditOutdated(join(bank, 'inexistente'), deps());
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining(USAGE) });
  });
});

describe('parseAuditArgs — CA-71', () => {
  it('reads --bank <dir> and --bank=<dir>', () => {
    expect(parseAuditArgs(['--bank', '/tmp/banco'])).toEqual({ ok: true, bank: '/tmp/banco' });
    expect(parseAuditArgs(['--bank=/tmp/banco'])).toEqual({ ok: true, bank: '/tmp/banco' });
  });

  it('fails without --bank or without its value', () => {
    expect(parseAuditArgs([])).toEqual({ ok: false });
    expect(parseAuditArgs(['--bank'])).toEqual({ ok: false });
    expect(parseAuditArgs(['--bank', '--other'])).toEqual({ ok: false });
    expect(parseAuditArgs(['--bank='])).toEqual({ ok: false });
  });

  it('explains how to run it', () => {
    expect(USAGE).toContain('npm run bank:audit-outdated -- --bank');
  });
});

describe('createIsVersioned — CA-71', () => {
  const repoRoot = '/repo';

  function runner(code: number) {
    const calls: Array<readonly string[]> = [];
    const run: CommandRunner = async (_, args) => {
      calls.push(args);
      return { code, stdout: '', stderr: '' };
    };
    return { run, calls };
  }

  it('treats a path outside the repository as not versioned, without calling git', async () => {
    const { run, calls } = runner(1);
    expect(await createIsVersioned(repoRoot, run)('/elsewhere/bank/reports/x.md')).toBe(false);
    expect(calls).toEqual([]);
  });

  it('treats a git-ignored path inside the repository as not versioned', async () => {
    const { run, calls } = runner(0);
    expect(await createIsVersioned(repoRoot, run)('/repo/data/question-bank/reports/x.md')).toBe(
      false,
    );
    expect(calls).toEqual([
      ['check-ignore', '-q', '--no-index', 'data/question-bank/reports/x.md'],
    ]);
  });

  it('treats a path inside the repository that git would track as versioned', async () => {
    const { run } = runner(1);
    expect(await createIsVersioned(repoRoot, run)('/repo/tests/reports/x.md')).toBe(true);
  });
});
