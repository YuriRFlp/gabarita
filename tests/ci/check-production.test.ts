import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

// Strict on purpose, as in workflow.test.ts: an unknown key has to be added here first.
const stepSchema = z.strictObject({
  uses: z.string().optional(),
  run: z.string().optional(),
  'timeout-minutes': z.number().optional(),
  env: z.record(z.string(), z.string()).optional(),
  with: z.record(z.string(), z.unknown()).optional(),
});

const jobSchema = z.strictObject({
  'runs-on': z.literal('ubuntu-latest'),
  'timeout-minutes': z.number(),
  needs: z.array(z.string()).optional(),
  if: z.string().optional(),
  permissions: z.record(z.string(), z.string()).optional(),
  steps: z.array(stepSchema),
});

const workflow = z
  .strictObject({
    name: z.string(),
    on: z.strictObject({ repository_dispatch: z.strictObject({ types: z.array(z.string()) }) }),
    permissions: z.record(z.string(), z.string()),
    concurrency: z.strictObject({ group: z.string(), 'cancel-in-progress': z.boolean() }),
    jobs: z.strictObject({ check: jobSchema, report: jobSchema }),
  })
  .parse(
    parse(
      readFileSync(
        new URL('../../.github/workflows/check-production.yml', import.meta.url),
        'utf8',
      ),
    ),
  );

const { check, report } = workflow.jobs;
const guard = check.steps[1]!;

describe('SPEC-025 — check-production.yml', () => {
  it('CA-1 — runs when Vercel says production changed', () => {
    expect(workflow.on.repository_dispatch.types).toEqual([
      'vercel.deployment.success',
      'vercel.deployment.promoted',
    ]);
  });

  it('ignores previews, which must not cancel the check of production either', () => {
    expect(check.if).toBe("github.event.client_payload.environment != 'preview'");
    expect(workflow.concurrency).toEqual({
      group: 'check-production-${{ github.event.client_payload.environment }}',
      'cancel-in-progress': true,
    });
  });

  it('CA-3 — fails a stuck check before the job is cancelled, so it is reported', () => {
    expect(check.steps.at(-1)?.['timeout-minutes']).toBeLessThan(check['timeout-minutes']);
  });

  it('shares no cache with the runs of pull requests', () => {
    for (const job of [check, report]) {
      const setupNode = job.steps.find((step) => step.uses?.startsWith('actions/setup-node@'));
      expect(setupNode?.with).toEqual({
        'node-version-file': '.nvmrc',
        'package-manager-cache': false,
      });
    }
  });

  it('CA-1 — checks the published commit, with public variables only', () => {
    expect(guard.env).toEqual({ SHA: '${{ github.event.client_payload.git.sha }}' });
    expect(check.steps.slice(2).map((step) => step.run ?? step.uses?.split('@')[0])).toEqual([
      'actions/setup-node',
      'npm ci --ignore-scripts',
      'npm run check:prod',
    ]);
    expect(check.steps.at(-1)?.env).toEqual({
      PRODUCTION_URL: '${{ vars.PRODUCTION_URL }}',
      NEXT_PUBLIC_SUPABASE_URL: '${{ vars.NEXT_PUBLIC_SUPABASE_URL }}',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '${{ vars.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY }}',
    });
    expect(check.permissions).toBeUndefined();
  });

  it('CA-2 — starts from main, with the history the guard needs', () => {
    expect(check.steps[0]?.with).toEqual({
      ref: 'main',
      'fetch-depth': 0,
      'persist-credentials': false,
    });
  });

  it('never puts data of the notice inside a command', () => {
    for (const step of [...check.steps, ...report.steps])
      expect(step.run ?? '').not.toContain('${{');
  });

  it('CA-3 — reports a failure with the code of main, installing nothing', () => {
    expect(report.needs).toEqual(['check']);
    expect(report.if).toBe('failure()');
    expect(report.steps[0]?.with).toEqual({ ref: 'main', 'persist-credentials': false });
    expect(report.steps.flatMap((step) => step.run ?? [])).toEqual([
      'node scripts/report-failure.ts',
    ]);
  });
});

describe('SPEC-025 CA-2 — the guard, run in a real repository', () => {
  let repository: string;
  let published: string;
  let outside: string;

  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd: repository,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();

  function commit(content: string): string {
    writeFileSync(join(repository, 'file'), content);
    git('add', 'file');
    git('commit', '-q', '--no-gpg-sign', '-m', content);
    return git('rev-parse', 'HEAD');
  }

  beforeAll(() => {
    repository = mkdtempSync(join(tmpdir(), 'gabarita-guard-'));
    git('init', '-q', '-b', 'main');
    published = commit('published');
    git('switch', '-q', '-c', 'other');
    outside = commit('outside');
    git('switch', '-q', 'main');
    commit('newer');
  });

  afterAll(() => rmSync(repository, { recursive: true, force: true }));

  // The same shell and flags GitHub uses for `run`.
  function runGuard(sha: string) {
    git('switch', '-q', 'main');
    const { status } = spawnSync('bash', ['-e', '-c', guard.run!], {
      cwd: repository,
      env: { ...process.env, SHA: sha },
    });
    return { status, head: git('rev-parse', 'HEAD') };
  }

  it('moves to a commit of main', () => {
    expect(runGuard(published)).toEqual({ status: 0, head: published });
  });

  it('refuses anything else and stays on main', () => {
    const main = git('rev-parse', 'main');
    for (const sha of [outside, '', 'main', 'f'.repeat(40), `${published}; true`]) {
      expect(runGuard(sha), sha).toEqual({ status: 1, head: main });
    }
  });
});
