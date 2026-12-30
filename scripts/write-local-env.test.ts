import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildLocalEnv, writeLocalEnv } from './write-local-env';

const LOCAL = {
  url: 'http://127.0.0.1:54321',
  publishableKey: 'publishable-value',
  secretKey: 'secret-value',
};
const EXPECTED =
  'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\n' +
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=publishable-value\n';

describe('SPEC-024 CA-10 and CA-11 — buildLocalEnv', () => {
  it('has only the two public variables', () => {
    expect(buildLocalEnv(LOCAL)).toEqual({ ok: true, content: EXPECTED });
  });

  it('refuses a URL that is not local', () => {
    expect(buildLocalEnv({ ...LOCAL, url: 'https://abc.supabase.co' }).ok).toBe(false);
  });
});

describe('SPEC-024 CA-10 and CA-11 — writeLocalEnv', () => {
  let dir: string;
  let file: string;
  let lines: string[];
  const run = (readLocal: () => typeof LOCAL) =>
    writeLocalEnv({ file, readLocal, log: (line) => lines.push(line) });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gabarita-env-'));
    file = join(dir, '.env.local');
    lines = [];
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('writes the file without printing any key', () => {
    expect(run(() => LOCAL)).toBe('written');
    expect(readFileSync(file, 'utf8')).toBe(EXPECTED);
    expect(lines.join('\n')).not.toMatch(/publishable-value|secret-value/);
  });

  it('keeps an existing file as it is', () => {
    writeFileSync(file, 'MINE=1\n');
    expect(run(() => LOCAL)).toBe('refused');
    expect(readFileSync(file, 'utf8')).toBe('MINE=1\n');
  });

  it('writes nothing for a URL that is not local', () => {
    expect(run(() => ({ ...LOCAL, url: 'https://abc.supabase.co' }))).toBe('refused');
    expect(existsSync(file)).toBe(false);
  });

  it('refuses when the local Supabase cannot be read, without repeating the error', () => {
    const outcome = run(() => {
      throw new Error('status output with secret-value');
    });
    expect(outcome).toBe('refused');
    expect(existsSync(file)).toBe(false);
    expect(lines.join('\n')).not.toContain('secret-value');
  });
});
