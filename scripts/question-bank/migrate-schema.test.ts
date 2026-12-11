import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { P1_ID, paperJson } from '#factories/exam-papers';
import { parseExamPaperFile } from '../../src/modules/questions/actions/exam-paper-file-schema.ts';
import { migrateBank, type MigrateDeps } from './migrate-schema.ts';

let bank: string;

function legacyPaper() {
  const paper = paperJson(P1_ID);
  paper.schema_version = '1.0';
  delete paper.agency_kind;
  for (const question of paper.questions) {
    const legacy: Record<string, unknown> = question;
    delete legacy.topics;
    delete legacy.needs_manual_check;
    delete legacy.outdated;
  }
  return paper;
}

const paperPath = () => join(bank, 'papers', `${P1_ID}.json`);
const hash = async () =>
  createHash('sha256')
    .update(await readFile(paperPath()))
    .digest('hex');

function deps(overrides: Partial<MigrateDeps> = {}): MigrateDeps {
  return {
    listDir: (path) => readdir(path),
    readFile: (path) => readFile(path, 'utf8'),
    writeFile: vi.fn((path: string, content: string) => writeFile(path, content, 'utf8')),
    isVersioned: async () => false,
    log: vi.fn(),
    ...overrides,
  };
}

beforeEach(async () => {
  bank = await mkdtemp(join(tmpdir(), 'gabarita-migrate-'));
  await mkdir(join(bank, 'papers'));
  await writeFile(paperPath(), JSON.stringify(legacyPaper()));
});

afterEach(async () => {
  await rm(bank, { recursive: true, force: true });
});

describe('CA-2 — bank:migrate-schema', () => {
  it('converte 1.0 em 1.1 só acrescentando os campos novos', async () => {
    const before = legacyPaper();

    const code = await migrateBank(['--bank', bank], deps());

    const after = JSON.parse(await readFile(paperPath(), 'utf8')) as typeof before;
    expect(code).toBe(0);
    expect(after).toEqual({
      ...before,
      schema_version: '1.1',
      agency_kind: 'court',
      questions: before.questions.map((question) => ({
        ...question,
        topics: [],
        needs_manual_check: null,
        outdated: null,
      })),
    });
    expect(parseExamPaperFile(JSON.stringify(after)).ok).toBe(true);
  });

  it('não muda nada ao rodar de novo', async () => {
    await migrateBank(['--bank', bank], deps());
    const first = await hash();
    const second = deps();

    expect(await migrateBank(['--bank', bank], second)).toBe(0);

    expect(await hash()).toBe(first);
    expect(second.writeFile).not.toHaveBeenCalled();
  });

  it.each([[[]], [['--bank']], [['--bank', '--x']], [['--banco', 'x']]])(
    'sai com erro e mostra o uso com os argumentos %j',
    async (args) => {
      const injected = deps();

      expect(await migrateBank(args, injected)).toBe(1);

      expect(injected.log).toHaveBeenCalledWith(expect.stringContaining('Uso:'));
      expect(injected.writeFile).not.toHaveBeenCalled();
    },
  );

  it('recusa pasta versionada e não grava', async () => {
    const injected = deps({ isVersioned: async () => true });

    expect(await migrateBank(['--bank', bank], injected)).toBe(1);

    expect(injected.log).toHaveBeenCalledWith(expect.stringContaining('Recusado'));
    expect(injected.writeFile).not.toHaveBeenCalled();
  });

  it('sai com erro quando a pasta não existe', async () => {
    expect(await migrateBank(['--bank', join(bank, 'nada')], deps())).toBe(1);
  });

  it('relata o arquivo ilegível, converte os demais e sai com erro', async () => {
    await writeFile(join(bank, 'papers', 'a-quebrado.json'), '{ ');
    const injected = deps();

    expect(await migrateBank(['--bank', bank], injected)).toBe(1);

    expect(injected.log).toHaveBeenCalledWith('a-quebrado.json: não é um JSON legível.');
    expect(injected.writeFile).toHaveBeenCalledTimes(1);
  });
});
