import { describe, expect, it, vi } from 'vitest';
import type { ExamStatus } from '../src/modules/catalog/domain/catalog-types.ts';
import type { LoadedCatalog } from './catalog/catalog-schema.ts';
import {
  ownerTargetShares,
  runOwnerTargets,
  type OwnerTargetsDeps,
  type SaveResult,
} from './owner-targets.ts';

const PASSWORD = 'senha-ficticia-123';
const REF = 'projetoficticio';
const EMAIL = 'dono@example.com';

const examWith = (id: string, status: ExamStatus): LoadedCatalog['exams'][number] => ({
  file: `data/catalog/exams/${id}.json`,
  exam: {
    id,
    revision: 1,
    courts: ['trt99'],
    year: 2027,
    exam_board: 'banca',
    status,
    notice_url: null,
    source_url: 'https://www.example.com',
    verified_at: '2027-01-01',
    notes: [],
    positions: [
      {
        id: `${id}__analyst_it`,
        position: 'analyst_it',
        notice_title: 'Analista Judiciário',
        initial_salary: null,
        exam_date: null,
        exam_shift: null,
        duration_min: null,
        objective: null,
        essay: null,
      },
    ],
  },
});

const catalog: LoadedCatalog = {
  examBoards: [],
  rubrics: [],
  courts: [],
  positions: [],
  topics: [],
  legacyExams: {},
  exams: [examWith('open', 'notice_published'), examWith('next', 'expected')],
};

type TargetInput = Record<string, unknown>;
const target = (id: string, weight: unknown, extra: TargetInput = {}): TargetInput => ({
  exam_position_id: `${id}__analyst_it`,
  weight,
  ...extra,
});

function setup(
  targets: unknown = [target('open', 2), target('next', 1)],
  overrides: Partial<OwnerTargetsDeps> = {},
) {
  const lines: string[] = [];
  const deps = {
    args: ['--file', 'data/private/owner-targets.json'],
    repoRoot: '/repo',
    env: { SUPABASE_DB_PASSWORD: PASSWORD },
    catalog: () => catalog,
    isVersioned: vi.fn(async () => false),
    readFile: vi.fn(async () => JSON.stringify({ email: EMAIL, targets })),
    linkedRef: async () => REF,
    poolerUrl: async () => `postgresql://postgres.${REF}@pooler.example.com:5432/postgres`,
    rootCertificate: async () => 'certificado ficticio',
    confirm: vi.fn(async () => REF),
    save: vi.fn(async (): Promise<SaveResult> => 'saved'),
    log: (line) => lines.push(line),
    ...overrides,
  } satisfies OwnerTargetsDeps;
  return { deps, output: () => lines.join('\n') };
}

const DRY_RUN = { args: ['--file', 'data/private/owner-targets.json', '--dry-run'] };

describe('SPEC-008 CA-5 — shares of the targets', () => {
  const sharesOf = (...weights: number[]) => {
    const result = ownerTargetShares(weights.map((weight, index) => ({ id: `${index}`, weight })));
    return result.kind === 'shares' ? [...result.shares.values()] : result.kind;
  };

  it.each([
    ['a single target', [7], [1000]],
    ['an exact split', [5, 3, 2], [500, 300, 200]],
    ['a tie, broken by the file order', [1, 1, 1], [334, 333, 333]],
    ['the largest remainder', [1, 5], [167, 833]],
    ['a target with weight 0', [0, 4], [0, 1000]],
  ])('%s', (_label, weights, expected) => {
    expect(sharesOf(...weights)).toEqual(expected);
  });

  it('always sums to 1000', () => {
    for (let a = 0; a <= 10; a += 1) {
      for (let b = 0; b <= 10; b += 1) {
        for (let c = 1; c <= 10; c += 1) {
          const shares = sharesOf(a, b, c, 7) as number[];
          expect(shares.reduce((sum, share) => sum + share, 0)).toBe(1000);
        }
      }
    }
  });

  it('has no shares when every weight is 0', () => {
    expect(sharesOf(0, 0)).toBe('no_weights');
  });
});

describe('SPEC-008 CA-22 — owner:targets, checking the file', () => {
  it('shows the table and saves nothing with --dry-run', async () => {
    const { deps, output } = setup(undefined, { ...DRY_RUN, env: {} });

    expect(await runOwnerTargets(deps)).toBe(0);

    expect(output()).toContain('cargo · peso · fatia');
    expect(output()).toContain('open__analyst_it · 2 · 66,7%');
    expect(output()).toContain('next__analyst_it · 1 · 33,3%');
    expect(output()).toContain('nada foi gravado');
    expect(deps.save).not.toHaveBeenCalled();
    expect(deps.confirm).not.toHaveBeenCalled();
  });

  it('says so when every weight is 0', async () => {
    const { deps, output } = setup([target('open', 0)], DRY_RUN);

    expect(await runOwnerTargets(deps)).toBe(0);
    expect(output()).toContain('open__analyst_it · 0 · —');
    expect(output()).toContain('Todos os pesos são 0');
  });

  it.each([
    ['unknown position', [target('nada', 1)], 'nada__analyst_it: cargo inexistente'],
    ['weight above 10', [target('open', 11)], 'targets.0.weight: deve ser de 0 a 10'],
    ['negative weight', [target('open', -1)], 'targets.0.weight: deve ser de 0 a 10'],
    ['fractional weight', [target('open', 1.5)], 'targets.0.weight: deve ser um inteiro'],
    ['repeated position', [target('open', 1), target('open', 2)], 'cargo repetido'],
    ['no target', [], 'targets: deve ter ao menos um cargo'],
    [
      'enrolled before the notice',
      [target('next', 1, { enrolled: true })],
      'next__analyst_it: "enrolled" só vale depois do edital publicado',
    ],
    [
      'estimated date after the notice',
      [target('open', 1, { estimated_exam_date: '2027-05-01' })],
      'open__analyst_it: "estimated_exam_date" só vale antes do edital publicado',
    ],
    [
      'impossible date',
      [target('next', 1, { estimated_exam_date: '2027-02-30' })],
      'targets.0.estimated_exam_date: deve ser uma data',
    ],
  ])('refuses the file: %s', async (_label, targets, message) => {
    const { deps, output } = setup(targets);

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain(message);
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('describes a wrong type and an unknown field in Portuguese', async () => {
    const { deps, output } = setup([target('open', 'dez', { extra: 1 })]);

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('targets.0.weight:');
    expect(output()).not.toMatch(/Invalid|expected|Unrecognized/);
  });

  it('reports an invalid catalog without a stack trace', async () => {
    const { deps, output } = setup(undefined, {
      catalog: () => {
        throw new Error('courts.json · 0.id: inválido');
      },
    });

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('Catálogo inválido: courts.json');
  });

  it('accepts enrollment after the notice and an estimated date before it', async () => {
    const { deps } = setup(
      [
        target('open', 1, { enrolled: true }),
        target('next', 1, { estimated_exam_date: '2027-05-01' }),
      ],
      DRY_RUN,
    );

    expect(await runOwnerTargets(deps)).toBe(0);
  });

  it('refuses a versioned path before reading the file', async () => {
    const { deps, output } = setup(undefined, { isVersioned: async () => true });

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('Recusado');
    expect(deps.readFile).not.toHaveBeenCalled();
  });

  it('does not repeat the content of a broken file', async () => {
    const { deps, output } = setup(undefined, { readFile: async () => `{"email": ${EMAIL}` });

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('JSON inválido');
    expect(output()).not.toContain(EMAIL);
  });

  it.each([[[]], [['--file']], [['--file', '--dry-run']], [['--file', 'x', '--outro']]])(
    'shows the usage for %j',
    async (args) => {
      const { deps, output } = setup(undefined, { args });

      expect(await runOwnerTargets(deps)).toBe(1);
      expect(output()).toContain('Uso:');
    },
  );
});

describe('SPEC-008 CA-22 — owner:targets, guards of the production write', () => {
  it('saves after the project reference is typed', async () => {
    const { deps, output } = setup();

    expect(await runOwnerTargets(deps)).toBe(0);
    expect(deps.save).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'remote', readOnly: false }),
      expect.objectContaining({ email: EMAIL }),
    );
    expect(output()).toContain('2 alvos gravados.');
  });

  it('saves nothing when the reference is different', async () => {
    const { deps, output } = setup(undefined, { confirm: async () => 'sim' });

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('Nada foi gravado.');
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('stops without the database password', async () => {
    const { deps, output } = setup(undefined, { env: {} });

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('SUPABASE_DB_PASSWORD');
    expect(deps.save).not.toHaveBeenCalled();
  });

  it('uses the local database without confirmation with --local', async () => {
    const { deps } = setup(undefined, { args: ['--file', 'x.json', '--local'], env: {} });

    expect(await runOwnerTargets(deps)).toBe(0);
    expect(deps.save).toHaveBeenCalledWith({ kind: 'local', readOnly: false }, expect.anything());
    expect(deps.confirm).not.toHaveBeenCalled();
  });

  it('fails without the password in the message when the database refuses', async () => {
    const { deps, output } = setup(undefined, {
      save: async () => {
        throw new Error(`connection refused for ${PASSWORD}`);
      },
    });

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('Falha:');
    expect(output()).not.toContain(PASSWORD);
  });

  it('says that the save is unconfirmed when the connection drops at the commit', async () => {
    const { deps, output } = setup(undefined, { save: async () => 'unconfirmed' });

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('não foi possível confirmar');
    expect(output()).not.toContain('Nada foi gravado');
  });

  it('points to the seed when the database does not have the position yet', async () => {
    const { deps, output } = setup(undefined, {
      save: async () => {
        throw Object.assign(new Error('violates foreign key constraint'), { code: '23503' });
      },
    });

    expect(await runOwnerTargets(deps)).toBe(1);
    expect(output()).toContain('Aplique o seed');
  });
});
