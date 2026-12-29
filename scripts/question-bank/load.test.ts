import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  EXAM_PAPERS_BANK,
  LOAD_NOW,
  P1_ID,
  P2_ID,
  loadContext,
  paperJson,
  paperTexts,
  rawPaper,
} from '#factories/exam-papers';
import type {
  ExistingQuestionRef,
  StoredPaperRef,
} from '../../src/modules/questions/domain/load-plan.ts';
import { connectionConfig } from '../db-connection.ts';
import type { LoadTarget } from './load-target.ts';
import { loadQuestionBank, parseLoadArgs, readBankFiles, type LoadDeps } from './load.ts';

const PASSWORD = 'senha-ficticia-123';
const REF = 'projetoficticio';
const POOLER = `postgresql://postgres.${REF}@aws-0-xx.pooler.supabase.com:5432/postgres`;

type FakeStore = {
  bySourceKey?: Record<string, StoredPaperRef>;
  naturalKey?: StoredPaperRef;
  hashes?: Map<string, ExistingQuestionRef>;
};

function fakeTarget(store: FakeStore = {}) {
  return {
    readCatalog: vi.fn(async () => loadContext()),
    findPaperBySourceKey: vi.fn(async (key: string) => store.bySourceKey?.[key] ?? null),
    findPaperByNaturalKey: vi.fn(async () => store.naturalKey ?? null),
    findExistingHashes: vi.fn(async () => store.hashes ?? new Map()),
    loadPaper: vi.fn<LoadTarget['loadPaper']>(async (_paper, questions) => ({
      ok: true,
      paperId: 'id',
      loadedCount: questions.length,
    })),
    close: vi.fn(async () => {}),
  } satisfies LoadTarget;
}

const bankFile = (id: string, raw = rawPaper(id)) => ({ fileName: `${id}.json`, raw });

function setup(overrides: Partial<LoadDeps> = {}, target = fakeTarget()) {
  const lines: string[] = [];
  const deps = {
    args: ['--bank', '/banco'],
    repoRoot: '/repo',
    env: {},
    now: LOAD_NOW,
    readBank: vi.fn(async () => [bankFile(P2_ID), bankFile(P1_ID)]),
    isVersioned: vi.fn(async () => false),
    linkedRef: async () => REF,
    poolerUrl: async () => POOLER,
    rootCertificate: async () => 'certificado ficticio',
    openTarget: vi.fn(async () => target),
    sha256Hex: async (text) => createHash('sha256').update(text).digest('hex'),
    confirm: vi.fn(async () => REF),
    log: (line) => lines.push(line),
    ...overrides,
  } satisfies LoadDeps;
  return { deps, target, output: () => lines.join('\n') };
}

const remote = (overrides: Partial<LoadDeps> = {}) => ({
  args: ['--bank', '/banco', '--remote'],
  env: { SUPABASE_DB_PASSWORD: PASSWORD },
  ...overrides,
});

describe('CA-10 — argumentos e arquivos', () => {
  it.each([
    [[]],
    [['--check']],
    [['--bank']],
    [['--bank', '--check']],
    [['--bank', 'x', '--paper']],
    [['--bank', 'x', '--outro']],
  ])('mostra o uso e sai com 1 para %j', async (args) => {
    const { deps, output } = setup({ args });

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain('Uso:');
    expect(deps.openTarget).not.toHaveBeenCalled();
  });

  it('lê várias opções --paper', () => {
    expect(parseLoadArgs(['--bank', 'x', '--paper', 'a', '--paper', 'b', '--check'])).toEqual({
      bank: 'x',
      papers: ['a', 'b'],
      check: true,
      remote: false,
    });
  });

  it('carrega só a prova pedida', async () => {
    const { deps, target, output } = setup({ args: ['--bank', '/banco', '--paper', P1_ID] });

    expect(await loadQuestionBank(deps)).toBe(0);

    expect(target.loadPaper).toHaveBeenCalledTimes(1);
    expect(output()).not.toContain(P2_ID);
  });

  it('lista os ids disponíveis quando --paper não existe', async () => {
    const { deps, output } = setup({ args: ['--bank', '/banco', '--paper', 'nada'] });

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain(`Prova não encontrada: nada. Disponíveis: ${P2_ID}, ${P1_ID}.`);
    expect(deps.openTarget).not.toHaveBeenCalled();
  });

  it('recusa pasta versionada sem ler os arquivos', async () => {
    const { deps, output } = setup({ isVersioned: vi.fn(async () => true) });

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain('Recusado');
    expect(deps.readBank).not.toHaveBeenCalled();
  });

  it('informa quando a pasta não existe', async () => {
    const { deps, output } = setup({
      readBank: async () => {
        throw new Error('ENOENT');
      },
    });

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain('não encontrada');
  });

  it.each([
    ['não é JSON', '{ ', 'não é um JSON válido'],
    [
      'falha no formato',
      JSON.stringify({ ...paperJson(P2_ID), schema_version: '1.0' }),
      'schema_version',
    ],
  ])('mostra como bloqueado o arquivo que %s e segue com os demais', async (_c, raw, message) => {
    const { deps, target, output } = setup({
      readBank: async () => [bankFile('quebrada', raw), bankFile(P1_ID)],
    });

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain('Bloqueada');
    expect(output()).toContain(message);
    expect(target.loadPaper).toHaveBeenCalledTimes(1);
    expect(output()).toContain('1 provas carregadas, 5 questões gravadas; 1 bloqueadas.');
  });

  it('lê só os .json de papers/, em ordem de nome', async () => {
    const files = await readBankFiles(EXAM_PAPERS_BANK);

    expect(files.map((file) => file.fileName)).toEqual([`${P2_ID}.json`, `${P1_ID}.json`]);
  });
});

describe('CA-11 — resumo', () => {
  it('traz prova, banca, órgão, ano, cargo, gabarito, contagens, puladas e avisos', async () => {
    const { deps, output } = setup();

    await loadQuestionBank(deps);

    expect(output()).toContain(`${P1_ID} — FCC, TRT-99 2024, Tecnologia da Informação`);
    expect(output()).toContain(
      'Carregar: 5 questões (1 anuladas, 1 desatualizadas); gabarito definitivo.',
    );
    expect(output()).toContain('gabarito preliminar.');
    expect(output()).toContain('Puladas: 1 dependem de figura, 2 de assunto geral.');
    expect(output()).toContain('Conferir classificação: 7 (seg_infra).');
    expect(output()).toContain('Aviso: Questão 6: sem subtópico.');
    expect(output().trimEnd().split('\n').at(-1)).toBe(
      '2 provas carregadas, 9 questões gravadas; 0 bloqueadas.',
    );
  });

  it('mostra a data da carga da prova já carregada, em Brasília', async () => {
    const createdAt = new Date('2026-12-02T01:00:00Z');
    const target = fakeTarget({
      bySourceKey: { [P1_ID]: { id: 'p', sourceKey: P1_ID, createdAt } },
    });
    const { deps, output } = setup({ readBank: async () => [bankFile(P1_ID)] }, target);

    expect(await loadQuestionBank(deps)).toBe(0);

    expect(output()).toContain('Já carregada em 01/12/2026.');
    expect(output()).toContain('Nada a gravar; 0 bloqueadas.');
    expect(target.loadPaper).not.toHaveBeenCalled();
  });

  it('mostra a questão já no banco com a prova de origem', async () => {
    const copy = { ...paperJson(P1_ID), id: 'copia', court: 'TRT-98' };
    const { deps, output } = setup({
      readBank: async () => [bankFile(P1_ID), bankFile('copia', JSON.stringify(copy))],
    });

    await loadQuestionBank(deps);

    expect(output()).toContain(`Já no banco: questão 5 (prova ${P1_ID}, questão 5).`);
    expect(output()).toContain('Nada a carregar.');
  });

  it('identifica a questão já no banco que não veio de arquivo', async () => {
    const hashes = new Map<string, ExistingQuestionRef>();
    const target = fakeTarget({ hashes });
    const { deps, output } = setup(
      {
        readBank: async () => [bankFile(P2_ID)],
        sha256Hex: async (text) => (text.includes('Item fictício 1') ? 'um' : text),
      },
      target,
    );
    hashes.set('v1:um', { sourceKey: null, number: null });

    await loadQuestionBank(deps);

    expect(output()).toContain('Já no banco: questão 1 (prova sem identificador, questão ?).');
  });

  it('bloqueia a prova cuja chave natural já existe', async () => {
    const target = fakeTarget({
      naturalKey: { id: 'p', sourceKey: null, createdAt: LOAD_NOW },
    });
    const { deps, output } = setup({}, target);

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain('Já existe uma prova');
    expect(target.loadPaper).not.toHaveBeenCalled();
  });

  it('não mostra enunciado, alternativa nem texto-base, mesmo em prova bloqueada', async () => {
    const unclassified = paperJson(P1_ID);
    unclassified.questions[4]!.topics = [];
    const invalid = paperJson(P1_ID);
    invalid.questions[4]!.extra = true;
    const { deps, output } = setup({
      readBank: async () => [
        bankFile(P2_ID),
        bankFile(P1_ID),
        bankFile('sem-assunto', JSON.stringify({ ...unclassified, id: 'sem-assunto' })),
        bankFile('invalida', JSON.stringify(invalid)),
      ],
    });

    await loadQuestionBank(deps);

    for (const text of [...paperTexts(P1_ID), ...paperTexts(P2_ID)]) {
      expect(output()).not.toContain(text.trim());
    }
  });
});

describe('CA-12 — --check', () => {
  it('abre o alvo só para leitura, não grava e sai com 0', async () => {
    const { deps, target, output } = setup({ args: ['--bank', '/banco', '--check'] });

    expect(await loadQuestionBank(deps)).toBe(0);

    expect(deps.openTarget).toHaveBeenCalledWith({ kind: 'local', readOnly: true });
    expect(target.loadPaper).not.toHaveBeenCalled();
    expect(output()).toContain('2 provas a carregar, 9 questões; 0 bloqueadas. Nada foi gravado.');
  });

  it('sai com 1 quando uma prova está bloqueada', async () => {
    const { deps, target } = setup({
      args: ['--bank', '/banco', '--check'],
      readBank: async () => [bankFile('x', '{'), bankFile(P1_ID)],
    });

    expect(await loadQuestionBank(deps)).toBe(1);
    expect(target.loadPaper).not.toHaveBeenCalled();
  });

  it('não pede confirmação no remoto', async () => {
    const { deps } = setup(remote({ args: ['--bank', '/banco', '--check', '--remote'] }));

    expect(await loadQuestionBank(deps)).toBe(0);

    expect(deps.confirm).not.toHaveBeenCalled();
    expect(deps.openTarget).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'remote', readOnly: true }),
    );
  });
});

describe('CA-9 — payload de load_exam_paper', () => {
  it('leva source_key, gabarito, desatualizada e assuntos com subtopic_id', async () => {
    const { deps, target } = setup({ readBank: async () => [bankFile(P1_ID)] });

    await loadQuestionBank(deps);

    const [paper, questions] = target.loadPaper.mock.calls[0]!;
    expect(paper).toMatchObject({ source_key: P1_ID, answer_key_status: 'final' });
    expect(questions).toHaveLength(5);
    expect(questions[1]).toMatchObject({
      number: 5,
      exam_board_id: 'fcc',
      source: 'past_paper',
      commentary_md: null,
      commentary_source: null,
      content_hash: expect.stringMatching(/^v1:[0-9a-f]{64}$/),
      outdated_reason: null,
      outdated_at: null,
      topics: [{ topic_id: 'banco_dados', subtopic_id: 'banco_dados-2' }],
    });
    expect(questions[4]).toMatchObject({
      outdated_reason: 'Norma inventada revogada.',
      outdated_replaced_by: 'Norma inventada nova',
      outdated_at: '2026-11-30T03:00:00.000Z',
    });
  });
});

describe('CA-13 — alvo, senha e confirmação', () => {
  it('usa o alvo local por padrão e não pede confirmação', async () => {
    const { deps } = setup();

    await loadQuestionBank(deps);

    expect(deps.openTarget).toHaveBeenCalledWith({ kind: 'local', readOnly: false });
    expect(deps.confirm).not.toHaveBeenCalled();
  });

  it('conecta o alvo local em 127.0.0.1:54322', () => {
    expect(connectionConfig({ kind: 'local', readOnly: false })).toMatchObject({
      host: '127.0.0.1',
      port: 54322,
    });
  });

  it('conecta o remoto pelo pooler, verificando o certificado', () => {
    const config = connectionConfig({
      kind: 'remote',
      poolerUrl: POOLER,
      password: PASSWORD,
      ca: 'certificado ficticio',
      readOnly: false,
    });

    expect(config).toEqual({
      host: 'aws-0-xx.pooler.supabase.com',
      port: 5432,
      user: `postgres.${REF}`,
      password: PASSWORD,
      database: 'postgres',
      ssl: { ca: 'certificado ficticio', rejectUnauthorized: true },
    });
  });

  it('assume a porta e o banco padrão quando a URL do pooler não os traz', () => {
    const config = connectionConfig({
      kind: 'remote',
      poolerUrl: 'postgresql://postgres@host.example',
      password: PASSWORD,
      ca: 'c',
      readOnly: false,
    });

    expect(config).toMatchObject({ port: 5432, database: 'postgres' });
  });

  it.each([
    ['sem a senha', { env: {} }, 'SUPABASE_DB_PASSWORD'],
    ['sem o project-ref', { linkedRef: async () => null }, 'npm run db:link'],
    ['sem o pooler-url', { poolerUrl: async () => null }, 'npm run db:link'],
    ['sem o certificado', { rootCertificate: async () => null }, 'supabase/prod-ca-2021.crt'],
  ])('não conecta %s', async (_case, override, message) => {
    const { deps, output } = setup(remote(override));

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain(message);
    expect(deps.openTarget).not.toHaveBeenCalled();
  });

  it('mostra o resumo e o lembrete de backup antes de pedir o identificador', async () => {
    let shownBeforePrompt = '';
    const context = setup(
      remote({
        confirm: vi.fn(async () => {
          shownBeforePrompt = context.output();
          return ` ${REF} `;
        }),
      }),
    );

    expect(await loadQuestionBank(context.deps)).toBe(0);

    expect(shownBeforePrompt).toContain('Carregar: 5 questões');
    expect(shownBeforePrompt).toContain(`Alvo: produção (${REF}). Fez o backup de hoje`);
    expect(context.target.loadPaper).toHaveBeenCalledTimes(2);
  });

  it.each(['', 'sim', `${REF}x`])('não grava nada com a resposta "%s"', async (answer) => {
    const { deps, target, output } = setup(remote({ confirm: vi.fn(async () => answer) }));

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain('Nada foi gravado');
    expect(target.loadPaper).not.toHaveBeenCalled();
    expect(target.close).toHaveBeenCalled();
  });

  it.each([
    [new Error(`password authentication failed: ${PASSWORD}`), '***'],
    ['texto solto', 'erro desconhecido'],
  ])('não deixa a senha aparecer no erro %s', async (error, shown) => {
    const { deps, output } = setup(
      remote({
        openTarget: vi.fn(async () => {
          throw error;
        }),
      }),
    );

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(output()).toContain(shown);
    expect(output()).not.toContain(PASSWORD);
  });
});

describe('CA-14 — falha na gravação', () => {
  it('interrompe na prova que falha e informa o que já foi gravado', async () => {
    const target = fakeTarget();
    target.loadPaper
      .mockResolvedValueOnce({ ok: true, paperId: 'a', loadedCount: 4 })
      .mockResolvedValueOnce({ ok: false, code: '23505', message: 'a prova já está no banco' });
    const third = { ...paperJson(P2_ID), id: 'terceira', court: 'TRF-98' };
    third.questions = third.questions.map((question) => ({
      ...question,
      statement: `Item fictício extra ${String(question.number)}.`,
    }));
    const { deps, output } = setup(
      {
        readBank: async () => [
          bankFile(P2_ID),
          bankFile(P1_ID),
          bankFile('terceira', JSON.stringify(third)),
        ],
      },
      target,
    );

    expect(await loadQuestionBank(deps)).toBe(1);

    expect(target.loadPaper).toHaveBeenCalledTimes(2);
    expect(output()).toContain(`Falha em ${P1_ID}: a prova já está no banco.`);
    expect(output()).toContain('Antes da falha: 1 provas, 4 questões gravadas.');
    expect(target.close).toHaveBeenCalled();
  });
});
