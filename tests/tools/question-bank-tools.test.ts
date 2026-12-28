import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  chmodSync,
  mkdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../..', import.meta.url));
const TOOLS = join(REPO, 'tools/question-bank');
const SCRIPTS = readdirSync(TOOLS).filter((file) => file.endsWith('.py'));
const CONFIG = JSON.parse(
  readFileSync(
    new URL('../fixtures/question-bank/config/trt-99-2024-analista-ti.json', import.meta.url),
    'utf8',
  ),
) as Record<string, unknown>;

const folders: string[] = [];
function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'question-bank-'));
  folders.push(path);
  return path;
}
afterAll(() => folders.forEach((path) => rmSync(path, { recursive: true, force: true })));

// -B keeps __pycache__ out of the repository; -I is how the scripts are run.
const python = (args: string[]) =>
  spawnSync('python3', ['-I', '-B', ...args], { cwd: REPO, encoding: 'utf8' });

const contents = (path: string) => readdirSync(path, { recursive: true }).map(String).sort();

describe('CA-4 — scripts no repositório', () => {
  it.each(SCRIPTS)('%s compila', (script) => {
    const code = 'import sys; compile(open(sys.argv[1]).read(), sys.argv[1], "exec")';

    expect(() =>
      execFileSync('python3', ['-I', '-B', '-c', code, join(TOOLS, script)]),
    ).not.toThrow();
  });

  it.each(SCRIPTS)('%s não tem caminho absoluto', (script) => {
    expect(readFileSync(join(TOOLS, script), 'utf8')).not.toMatch(/\/home\/|\/mnt\/|\/tmp\/|C:\\/);
  });

  it('não tem o flatten.py e fixa as versões das dependências', () => {
    expect(SCRIPTS).not.toContain('flatten.py');
    const lines = readFileSync(join(TOOLS, 'requirements.txt'), 'utf8').trim().split('\n');
    for (const line of lines) expect(line).toMatch(/^[\w.-]+==\d+(\.\d+)+$/);
  });
});

function callBankPaths(expression: string, ...args: string[]) {
  const code = [
    'import sys',
    'from pathlib import Path',
    'sys.path.insert(0, sys.argv[1])',
    'import bank_paths',
    'try:',
    `    print(${expression})`,
    'except bank_paths.BankPathError as error:',
    '    print("erro:", error)',
  ].join('\n');
  return python(['-c', code, TOOLS, ...args]).stdout.trim();
}

describe('CA-5 — guardas de caminho', () => {
  const resolveIn = (bank: string, value: string) =>
    callBankPaths(
      'bank_paths.resolve_in_bank(Path(sys.argv[2]), sys.argv[3], "layout")',
      bank,
      value,
    );
  const ensure = (bank: string) =>
    callBankPaths('bank_paths.ensure_private_bank(Path(sys.argv[2]))', bank);

  it('resolve o caminho relativo dentro do banco', () => {
    const bank = folder();

    expect(resolveIn(bank, 'work/a.txt')).toMatch(/question-bank-\w+\/work\/a\.txt$/);
  });

  it.each(['/home/claude/a.txt', 'C:\\banco\\a.txt', 'C:/banco/a.txt'])(
    'recusa o caminho absoluto %s',
    (value) => {
      expect(resolveIn(folder(), value)).toBe(
        'erro: Caminho absoluto em layout: use um caminho relativo à pasta do banco',
      );
    },
  );

  it('recusa caminho que sai da pasta', () => {
    expect(resolveIn(folder(), '../x')).toBe('erro: layout aponta para fora da pasta do banco');
  });

  it('aceita pasta fora do repositório', () => {
    expect(ensure(folder())).toBe('None');
  });

  it('aceita pasta ignorada pelo Git mesmo que ainda não exista', () => {
    const repo = folder();
    execFileSync('git', ['init', '-q'], { cwd: repo });
    writeFileSync(join(repo, '.gitignore'), 'bank/\n');

    const result = callBankPaths(
      'bank_paths.ensure_private_bank(Path(sys.argv[2]), repo_root=Path(sys.argv[3]))',
      join(repo, 'bank'),
      repo,
    );

    expect(result).toBe('None');
  });

  it.each([
    ['versionada', join(REPO, 'docs')],
    ['que é o repositório', REPO],
    ['que contém o repositório', join(REPO, '..')],
    ['raiz do disco', '/'],
  ])('recusa pasta %s', (_case, bank) => {
    expect(ensure(bank)).toBe('erro: A pasta do banco não pode estar versionada no Git (ADR-025)');
  });
});

const run = (script: string, args: string[]) => python([join(TOOLS, script), ...args]);

describe('CA-6 — recusa antes de escrever', () => {
  const cases: Array<[string, string[]]> = [
    ['parse_mc.py', ['layout.txt', 'config.json', 'out.json']],
    ['build_mc.py', ['config.json', 'out.json']],
    ['build_cebraspe.py', ['config.json', 'out.json']],
  ];

  it.each(cases)('%s exige --bank', (script, args) => {
    const result = run(script, args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--bank');
  });

  it.each(cases)('%s recusa pasta versionada', (script, args) => {
    const result = run(script, ['--bank', 'docs', ...args]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('ADR-025');
  });

  it.each(cases)('%s recusa saída fora do banco', (script, args) => {
    const bank = folder();
    writeFileSync(join(bank, 'config.json'), JSON.stringify({ ...CONFIG, parts: [] }));

    const result = run(script, ['--bank', bank, ...args.slice(0, -1), '../out.json']);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('fora da pasta do banco');
    expect(contents(bank)).toEqual(['config.json']);
  });

  it.each([
    ['build_mc.py', { ...CONFIG, layout: '/home/claude/layout.txt' }, 'layout'],
    [
      'build_cebraspe.py',
      { paper: {}, parts: [{ parsed: '/home/claude/p.json', answer_key: 'k.txt' }] },
      'parts.parsed',
    ],
  ])('%s recusa caminho absoluto no config', (script, config, field) => {
    const bank = folder();
    writeFileSync(join(bank, 'config.json'), JSON.stringify(config));

    const result = run(script, ['--bank', bank, 'config.json', 'out.json']);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`Caminho absoluto em ${field}`);
    expect(contents(bank)).toEqual(['config.json']);
  });
});

describe('CA-14 — fidelidade confere comando e título', () => {
  it('lista o que não está no PDF', () => {
    const bank = folder();
    const bin = join(bank, 'bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'pdftotext'),
      '#!/bin/sh\necho "Enunciado inventado presente no caderno."\n',
    );
    chmodSync(join(bin, 'pdftotext'), 0o755);
    const paper = {
      id: 'x',
      stimuli: [{ id: 's1', title: 'Título que não está no caderno', text: '' }],
      questions: [
        {
          number: 1,
          statement: 'Enunciado inventado presente no caderno.',
          command: 'Comando que não está no caderno',
        },
      ],
    };
    writeFileSync(join(bank, 'paper.json'), JSON.stringify(paper));

    const result = spawnSync(
      'python3',
      ['-I', '-B', join(TOOLS, 'check_fidelity.py'), '--bank', bank, 'paper.json', 'booklet.pdf'],
      { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } },
    );

    expect(result.stdout).toContain('x: 2 trechos não encontrados');
    expect(result.stdout).toContain('s1 title');
    expect(result.stdout).toContain('q1 command');
  });

  it('separa o que o PDF não consegue provar', () => {
    const bank = folder();
    const bin = join(bank, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'pdftotext'), '#!/bin/sh\necho "Texto qualquer do caderno."\n');
    chmodSync(join(bin, 'pdftotext'), 0o755);
    const paper = {
      id: 'x',
      stimuli: [],
      questions: [
        {
          number: 1,
          has_figure: true,
          statement: 'Enunciado que depende de uma figura do caderno.',
          options: [{ key: 'A', text: '[imagem] Opção desenhada no caderno' }],
        },
        {
          number: 2,
          review: 'Fórmula transcrita da imagem do caderno',
          statement: '(∃x)(maisIdade(x) → maisJovem(x))',
        },
        { number: 3, statement: 'Enunciado inventado que não está no caderno.' },
      ],
    };
    writeFileSync(join(bank, 'paper.json'), JSON.stringify(paper));

    const result = spawnSync(
      'python3',
      ['-I', '-B', join(TOOLS, 'check_fidelity.py'), '--bank', bank, 'paper.json', 'booklet.pdf'],
      { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } },
    );

    expect(result.stdout).toContain('x: 1 trechos não encontrados');
    expect(result.stdout).toContain('x: 3 trechos não verificáveis pelo PDF');
    expect(result.stdout).toContain("('q3'");
    const [notFound] = result.stdout.split('não verificáveis');
    expect(notFound).not.toMatch(/'q[12]/);
  });
});
