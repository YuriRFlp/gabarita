import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { createAdminClient, createUser, setThemeInDb } from '#factories/users';
import { backupDirectoryName, buildManifest, summarizeDataDump } from './backup-db.ts';
import { BACKUP_FILES, manifestSchema, type BackupFile } from './backup-manifest.ts';
import { runCommand } from './command-runner.ts';
import { createVerifyDeps, verifyBackup } from './verify-backup.ts';

const SLOW = 240_000;
const DUMP_ARGS: Record<BackupFile, string[]> = {
  'roles.sql': ['--role-only'],
  'schema.sql': [],
  'data.sql': ['--data-only', '--use-copy'],
};

const fileInfo = (text: string) => ({
  bytes: Buffer.byteLength(text),
  sha256: createHash('sha256').update(text).digest('hex'),
});

let workDir: string;
let backupDir: string;

async function dumpLocal(file: BackupFile): Promise<string> {
  const result = await runCommand('npx', ['supabase', 'db', 'dump', ...DUMP_ARGS[file]]);
  if (result.code !== 0) throw new Error(`dump of ${file} failed: ${result.stderr}`);
  return result.stdout;
}

beforeAll(async () => {
  workDir = mkdtempSync(join(tmpdir(), 'gabarita-verify-'));
  const admin = createAdminClient();
  const user = await createUser(admin);
  await setThemeInDb(admin, user.id, 'dark');

  const contents: Record<BackupFile, string> = {
    'roles.sql': await dumpLocal('roles.sql'),
    'schema.sql': await dumpLocal('schema.sql'),
    'data.sql': await dumpLocal('data.sql'),
  };
  const now = new Date('2026-11-17T18:30:00Z');
  backupDir = join(workDir, backupDirectoryName(now));
  const manifest = buildManifest({
    now,
    gitCommit: 'd'.repeat(40),
    latestMigration: '20261117010000_essay_type_questions_and_case_study.sql',
    supabaseCliVersion: '3.2.0',
    files: {
      'roles.sql': fileInfo(contents['roles.sql']),
      'schema.sql': fileInfo(contents['schema.sql']),
      'data.sql': fileInfo(contents['data.sql']),
    },
    rowCounts: summarizeDataDump(contents['data.sql']),
  });
  mkdirSync(backupDir);
  for (const file of BACKUP_FILES) writeFileSync(join(backupDir, file), contents[file]);
  writeFileSync(join(backupDir, 'manifest.json'), JSON.stringify(manifest));
}, SLOW);

// Every column and every function of the public schema that the API should expose.
const SCHEMA_ITEMS = `
  select c.relname || '.' || a.attname
  from pg_attribute a join pg_class c on c.oid = a.attrelid
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
    and a.attnum > 0 and not a.attisdropped
  union
  select 'rpc/' || proname
  from pg_proc
  where pronamespace = 'public'::regnamespace and prorettype <> 'trigger'::regtype
    and has_function_privilege('service_role', oid, 'execute')`;

type ApiDescription = {
  definitions?: Record<string, { properties?: Record<string, unknown> }>;
  paths?: Record<string, unknown>;
};

/** What PostgREST has in its schema cache, from the description it publishes. */
async function readApiItems(): Promise<Set<string>> {
  const key = inject('localSecretKey');
  const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) throw new Error(`REST is not ready: HTTP status ${response.status}`);
  const api = (await response.json()) as ApiDescription;
  const columns = Object.entries(api.definitions ?? {}).flatMap(([table, { properties }]) =>
    Object.keys(properties ?? {}).map((column) => `${table}.${column}`),
  );
  const functions = Object.keys(api.paths ?? {})
    .filter((path) => path.startsWith('/rpc/'))
    .map((path) => path.slice(1));
  return new Set([...columns, ...functions]);
}

/**
 * The restore recreates the database under PostgREST and Auth, and PostgREST may keep a schema read
 * halfway through the migrations: some tables answer while others are missing. So the next test
 * files only start when the API knows everything the database has.
 */
async function waitForLocalApi(): Promise<void> {
  const { dbContainer } = await createVerifyDeps(() => {});
  const psql = async (sql: string) => {
    const args = ['exec', dbContainer, 'psql', '-U', 'postgres', '-Atc', sql];
    const result = await runCommand('docker', args);
    if (result.code !== 0) throw new Error(`psql failed: ${result.stderr}`);
    return result.stdout.split('\n').filter((line) => line !== '');
  };
  const admin = createAdminClient();
  await vi.waitFor(
    async () => {
      const expected = await psql(SCHEMA_ITEMS);
      expect(expected).not.toEqual([]);
      const known = await readApiItems();
      const missing = expected.filter((item) => !known.has(item));
      if (missing.length > 0) {
        await psql("notify pgrst, 'reload schema'");
        throw new Error(`REST does not know ${missing.length} items yet, as ${missing[0]}`);
      }
      const auth = await admin.auth.admin.listUsers({ perPage: 1 });
      if (auth.error) throw new Error(`Auth is not ready: ${auth.error.message}`);
    },
    { timeout: 60_000, interval: 1_000 },
  );
}

afterAll(async () => {
  rmSync(workDir, { recursive: true, force: true });
  await waitForLocalApi();
}, SLOW);

describe('CA-24 — backup:verify on the local Supabase', () => {
  it(
    'restores into an empty database and checks each table count against the manifest',
    async () => {
      const deps = await createVerifyDeps(() => {});

      const result = await verifyBackup(backupDir, deps);

      expect(result).toEqual({ ok: true });
    },
    SLOW,
  );

  it(
    'lists the difference per table when the manifest has a tampered count',
    async () => {
      const path = join(backupDir, 'manifest.json');
      const manifest = manifestSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
      const tampered = (manifest.rowCounts['auth.users'] ?? 0) + 1;
      manifest.rowCounts['auth.users'] = tampered;
      writeFileSync(path, JSON.stringify(manifest));
      const deps = await createVerifyDeps(() => {});

      const result = await verifyBackup(backupDir, deps);

      expect(result).toEqual({
        ok: false,
        reason: expect.stringContaining(`auth.users: esperado ${tampered}`),
      });
    },
    SLOW,
  );
});
