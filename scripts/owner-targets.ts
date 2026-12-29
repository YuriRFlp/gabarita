// Saves the owner's target profile as their own user_targets, from a local file that is never versioned (SPEC-008).
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { z } from 'zod';
import { isNoticePublished } from '../src/modules/catalog/domain/exam-status.ts';
import type { LoadedCatalog } from './catalog/catalog-schema.ts';
import { loadCatalog } from './catalog/load-catalog.ts';
import {
  CA_PATH,
  connectionConfig,
  connectionOptions,
  type ConnectionDeps,
  type TargetOptions,
} from './db-connection.ts';
import { readLinkedProjectRef, readPoolerUrl, scrubSecret } from './remote-env.ts';

const USAGE = 'Uso: npm run owner:targets -- --file <caminho> [--dry-run] [--local]';
const TOTAL_UNITS = 1000;

export const ownerTargetsFileSchema = z.strictObject({
  email: z.email({ error: 'deve ser um e-mail' }),
  targets: z
    .array(
      z.strictObject({
        exam_position_id: z.string().min(1),
        weight: z
          .number()
          .int({ error: 'deve ser um inteiro' })
          .min(0, { error: 'deve ser de 0 a 10' })
          .max(10, { error: 'deve ser de 0 a 10' }),
        enrolled: z.boolean().default(false),
        estimated_exam_date: z.iso
          .date({ error: 'deve ser uma data AAAA-MM-DD válida' })
          .nullable()
          .default(null),
      }),
    )
    .min(1, { error: 'deve ter ao menos um cargo' }),
});
export type OwnerTargetsFile = z.infer<typeof ownerTargetsFileSchema>;

export type TargetShares =
  { kind: 'shares'; shares: ReadonlyMap<string, number> } | { kind: 'no_weights' };

/**
 * Shares in thousandths that always sum to 1000, by the largest remainder with ties broken by the
 * file order (CA-5). Integer remainders over the same denominator keep the comparison exact.
 */
export function ownerTargetShares(
  targets: ReadonlyArray<{ id: string; weight: number }>,
): TargetShares {
  const total = targets.reduce((sum, target) => sum + target.weight, 0);
  if (total === 0) return { kind: 'no_weights' };

  const parts = targets.map(({ id, weight }) => ({
    id,
    floor: Math.floor((weight * TOTAL_UNITS) / total),
    remainder: (weight * TOTAL_UNITS) % total,
  }));
  const leftover = TOTAL_UNITS - parts.reduce((sum, part) => sum + part.floor, 0);
  // The sort is stable, so equal remainders keep the file order.
  const rounded = new Set(
    [...parts]
      .sort((a, b) => b.remainder - a.remainder)
      .slice(0, leftover)
      .map((part) => part.id),
  );
  return {
    kind: 'shares',
    shares: new Map(parts.map(({ id, floor }) => [id, floor + (rounded.has(id) ? 1 : 0)])),
  };
}

/** Rules that need the catalog; the messages are for the owner, in Portuguese. */
export function validateOwnerTargets(file: OwnerTargetsFile, catalog: LoadedCatalog): string[] {
  const statusByPosition = new Map(
    catalog.exams.flatMap(({ exam }) =>
      exam.positions.map((position) => [position.id, exam.status] as const),
    ),
  );
  const seen = new Set<string>();
  return file.targets.flatMap((target) => {
    const id = target.exam_position_id;
    const issues: string[] = [];
    if (seen.has(id)) issues.push(`${id}: cargo repetido no arquivo`);
    seen.add(id);
    const status = statusByPosition.get(id);
    if (status === undefined) return [...issues, `${id}: cargo inexistente no catálogo`];
    if (target.enrolled && !isNoticePublished(status)) {
      issues.push(`${id}: "enrolled" só vale depois do edital publicado`);
    }
    if (target.estimated_exam_date !== null && isNoticePublished(status)) {
      issues.push(`${id}: "estimated_exam_date" só vale antes do edital publicado`);
    }
    return issues;
  });
}

export type Statement = { text: string; values: unknown[] };

/**
 * Makes the user's targets equal to the file. The connection belongs to the database owner, but the
 * writes run as `authenticated` with the user's id, so RLS keeps every other user out of reach.
 */
export function buildOwnerTargetsStatements(file: OwnerTargetsFile, userId: string): Statement[] {
  const rows = JSON.stringify(file.targets);
  return [
    {
      text: `select set_config('request.jwt.claims', $1, true)`,
      values: [JSON.stringify({ sub: userId, role: 'authenticated' })],
    },
    { text: 'set local role authenticated', values: [] },
    {
      // RLS already limits this to the user; the filter keeps it so even if the role line is lost.
      text: 'delete from user_targets where user_id = $1 and exam_position_id <> all($2::text[])',
      values: [userId, file.targets.map((target) => target.exam_position_id)],
    },
    {
      // Unchanged rows are left alone, so running again does not touch updated_at.
      text: `insert into user_targets as t (exam_position_id, weight, enrolled, estimated_exam_date)
        select exam_position_id, weight, enrolled, estimated_exam_date
          from jsonb_to_recordset($1::jsonb)
            as r(exam_position_id text, weight smallint, enrolled boolean, estimated_exam_date date)
        on conflict (user_id, exam_position_id) do update
          set weight = excluded.weight,
              enrolled = excluded.enrolled,
              estimated_exam_date = excluded.estimated_exam_date
          where (t.weight, t.enrolled, t.estimated_exam_date)
            is distinct from (excluded.weight, excluded.enrolled, excluded.estimated_exam_date)`,
      values: [rows],
    },
  ];
}

/** `unconfirmed`: the commit was sent but its answer did not arrive, so the rows may have been saved. */
export type SaveResult = 'saved' | 'user_not_found' | 'unconfirmed';

/** One transaction: either every target of the file is saved or none is. */
export async function saveOwnerTargets(
  options: TargetOptions,
  file: OwnerTargetsFile,
): Promise<SaveResult> {
  const client = new pg.Client(connectionConfig(options));
  // A dropped connection fails the next query; without a listener it would crash the process.
  client.on('error', () => {});
  await client.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query<{ id: string }>(
      'select id from auth.users where lower(email) = lower($1)',
      [file.email],
    );
    const user = rows[0];
    if (!user) return 'user_not_found';
    for (const { text, values } of buildOwnerTargetsStatements(file, user.id)) {
      await client.query(text, values);
    }
    try {
      await client.query('commit');
    } catch {
      return 'unconfirmed';
    }
    return 'saved';
  } finally {
    // Closing the connection rolls back whatever was not committed.
    await client.end().catch(() => {});
  }
}

type Args = { file: string; dryRun: boolean; local: boolean };

export function parseOwnerTargetsArgs(args: readonly string[]): Args | null {
  const parsed: Args = { file: '', dryRun: false, local: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--dry-run') parsed.dryRun = true;
    else if (arg === '--local') parsed.local = true;
    else if (arg === '--file') {
      const value = args[(index += 1)];
      if (!value || value.startsWith('--')) return null;
      parsed.file = value;
    } else return null;
  }
  return parsed.file === '' ? null : parsed;
}

export type OwnerTargetsDeps = ConnectionDeps & {
  args: readonly string[];
  repoRoot: string;
  catalog: () => LoadedCatalog;
  isVersioned: (path: string) => Promise<boolean>;
  readFile: (path: string) => Promise<string>;
  confirm: (prompt: string) => Promise<string>;
  save: typeof saveOwnerTargets;
};

const formatShare = (units: number) => `${(units / 10).toFixed(1).replace('.', ',')}%`;

function shareTable(file: OwnerTargetsFile): string[] {
  const result = ownerTargetShares(
    file.targets.map((target) => ({ id: target.exam_position_id, weight: target.weight })),
  );
  const lines = ['cargo · peso · fatia'];
  for (const { exam_position_id: id, weight } of file.targets) {
    const share = result.kind === 'shares' ? formatShare(result.shares.get(id) ?? 0) : '—';
    lines.push(`${id} · ${weight} · ${share}`);
  }
  if (result.kind === 'no_weights') lines.push('Todos os pesos são 0: nenhum cargo tem fatia.');
  return lines;
}

function parseFile(
  raw: string,
): { ok: true; file: OwnerTargetsFile } | { ok: false; issues: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    // The parser message can quote the content, which has the owner's e-mail.
    return { ok: false, issues: ['(raiz): JSON inválido'] };
  }
  const result = ownerTargetsFileSchema.safeParse(json, { error: z.locales.pt().localeError });
  if (result.success) return { ok: true, file: result.data };
  return {
    ok: false,
    issues: result.error.issues.map(
      (issue) => `${issue.path.join('.') || '(raiz)'}: ${issue.message}`,
    ),
  };
}

const isForeignKeyViolation = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === '23503';

export async function runOwnerTargets(deps: OwnerTargetsDeps): Promise<0 | 1> {
  const { log } = deps;
  const args = parseOwnerTargetsArgs(deps.args);
  if (!args) {
    log(USAGE);
    return 1;
  }
  const path = resolve(deps.repoRoot, args.file);
  if (await deps.isVersioned(path)) {
    log(`Recusado: ${path} seria versionado no repositório público. Use data/private/.`);
    return 1;
  }
  let raw: string;
  try {
    raw = await deps.readFile(path);
  } catch {
    log(`Não foi possível ler ${path}.`);
    return 1;
  }

  const parsed = parseFile(raw);
  let issues: string[];
  try {
    issues = parsed.ok ? validateOwnerTargets(parsed.file, deps.catalog()) : parsed.issues;
  } catch (error) {
    log(`Catálogo inválido: ${error instanceof Error ? error.message : 'erro desconhecido'}`);
    return 1;
  }
  if (!parsed.ok || issues.length > 0) {
    log('Arquivo inválido:');
    for (const issue of issues) log(`- ${issue}`);
    return 1;
  }
  for (const line of shareTable(parsed.file)) log(line);
  if (args.dryRun) {
    log('Conferência: nada foi gravado.');
    return 0;
  }

  const connection = await connectionOptions({ remote: !args.local, readOnly: false }, deps);
  if (!connection) return 1;
  if (connection.ref !== null) {
    const answer = await deps.confirm(
      `Os alvos deste usuário em produção passam a ser só os da tabela. Para gravar, digite o identificador do projeto (${connection.ref}): `,
    );
    if (answer.trim() !== connection.ref) {
      log('Confirmação diferente do identificador do projeto. Nada foi gravado.');
      return 1;
    }
  }
  try {
    const result = await deps.save(connection.options, parsed.file);
    if (result === 'user_not_found') {
      log('Nenhum usuário com o e-mail do arquivo. Nada foi gravado.');
      return 1;
    }
    if (result === 'unconfirmed') {
      log(
        'A conexão caiu e não foi possível confirmar a gravação. Rode de novo; repetir é seguro.',
      );
      return 1;
    }
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      log('Há cargo que ainda não está neste banco. Aplique o seed do catálogo. Nada foi gravado.');
      return 1;
    }
    // Only the message: a driver error object can carry the connection settings.
    const message = error instanceof Error ? error.message : 'erro desconhecido';
    log(`Falha: ${scrubSecret(message, deps.env)}. Nada foi gravado.`);
    return 1;
  }
  log(`${parsed.file.targets.length} alvos gravados.`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { runCommand } = await import('./command-runner.ts');
  const { createIsVersioned } = await import('./question-bank/bank-path.ts');
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  try {
    process.exitCode = await runOwnerTargets({
      args: process.argv.slice(2),
      repoRoot,
      env: process.env,
      catalog: loadCatalog,
      isVersioned: createIsVersioned(repoRoot, runCommand),
      readFile: (path) => readFile(path, 'utf8'),
      linkedRef: () => readLinkedProjectRef(repoRoot),
      poolerUrl: () => readPoolerUrl(repoRoot),
      rootCertificate: () => readFile(resolve(repoRoot, CA_PATH), 'utf8').catch(() => null),
      confirm: (prompt) => readline.question(prompt),
      save: saveOwnerTargets,
      log: (line) => console.log(line),
    });
  } finally {
    readline.close();
  }
}
