import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

// Strict on purpose: an unknown key (matrix.exclude, shell, defaults, continue-on-error) could let
// verify pass without a suite, so it has to be added here first.
const stepSchema = z.strictObject({
  if: z.string().optional(),
  uses: z.string().optional(),
  run: z.string().optional(),
  'timeout-minutes': z.number().optional(),
  env: z.record(z.string(), z.string()).optional(),
  with: z.record(z.string(), z.unknown()).optional(),
});

const jobSchema = z.strictObject({
  'runs-on': z.literal('ubuntu-latest'),
  if: z.string().optional(),
  needs: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  'timeout-minutes': z.number(),
  strategy: z
    .strictObject({
      'fail-fast': z.boolean(),
      matrix: z.strictObject({ project: z.array(z.string()) }),
    })
    .optional(),
  steps: z.array(stepSchema),
});

const workflowSchema = z.strictObject({
  name: z.literal('CI'),
  permissions: z.record(z.string(), z.string()),
  on: z.strictObject({
    push: z.strictObject({ branches: z.array(z.string()) }),
    pull_request: z.null(),
  }),
  concurrency: z.strictObject({ group: z.string(), 'cancel-in-progress': z.string() }),
  jobs: z.strictObject({
    static: jobSchema,
    database: jobSchema,
    e2e: jobSchema,
    verify: jobSchema,
  }),
});

const text = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const workflow = workflowSchema.parse(parse(text));
const { static: staticJob, database, e2e, verify } = workflow.jobs;
const suites = { static: staticJob, database, e2e };

const commands = (job: z.infer<typeof jobSchema>) =>
  job.steps.flatMap((step) => (step.run ? [step.run] : []));

describe('SPEC-024 — CI workflow', () => {
  it('CA-12 — runs once per commit: pull requests and main', () => {
    expect(workflow.on).toEqual({ push: { branches: ['main'] }, pull_request: null });
  });

  it('CA-13 — cancels only the previous run of the same pull request', () => {
    expect(workflow.concurrency).toEqual({
      group: 'ci-${{ github.event.pull_request.number || github.sha }}',
      'cancel-in-progress': "${{ github.event_name == 'pull_request' }}",
    });
  });

  it('CA-1 — verify depends on every other job', () => {
    expect([...(verify.needs ?? [])].sort()).toEqual(Object.keys(suites).sort());
  });

  it('CA-2 — verify always runs and requires one success per dependency', () => {
    expect(verify.if).toBe('always()');
    const [step] = verify.steps;
    expect(verify.steps).toHaveLength(1);
    expect(step?.if).toBeUndefined();
    expect(step?.env).toEqual({ RESULTS: "${{ join(needs.*.result, ' ') }}" });
    const required = (verify.needs ?? []).map(() => 'success').join(' ');
    expect(step?.run).toBe(`test "$RESULTS" = "${required}"`);
  });

  it.each(Object.entries(suites))('%s cannot be skipped and has no soft failure', (_name, job) => {
    expect(job.if).toBeUndefined();
    expect(job.needs).toBeUndefined();
    const conditional = job.steps.filter((step) => step.if !== undefined);
    expect(conditional.filter((step) => step.run !== undefined)).toEqual([]);
  });

  it('runs the static checks in the agreed order', () => {
    expect(commands(staticJob)).toEqual([
      'npm ci',
      'npm run lint',
      'npm run typecheck',
      'npm run format:check',
      'npm run test:coverage',
      'npm run build',
    ]);
  });

  it('CA-8 — runs pgTAP, the type drift check and the integration tests', () => {
    expect(commands(database)).toEqual([
      'npm ci',
      'sudo sysctl -w net.ipv4.ip_local_reserved_ports=54320-54329',
      'npm run db:start:ci',
      'npm run env:local',
      'npm run db:test',
      'npm run db:types && git diff --exit-code -- src/shared/supabase/database.types.ts',
      'npm run test:int',
    ]);
  });

  it('runs both Playwright projects, each one to the end', () => {
    expect(e2e.strategy).toEqual({
      'fail-fast': false,
      matrix: { project: ['desktop', 'mobile'] },
    });
    expect(commands(e2e)).toEqual([
      'npm ci',
      'sudo sysctl -w net.ipv4.ip_local_reserved_ports=54320-54329',
      'npm run db:start:ci',
      'npm run env:local',
      'npx playwright install chromium',
      'npx playwright test --project=${{ matrix.project }}',
    ]);
  });

  it('ends a stuck Playwright before the job, so the trace is still uploaded', () => {
    const run = e2e.steps.find((step) => step.run?.startsWith('npx playwright test'));
    expect(run?.['timeout-minutes']).toBeLessThan(e2e['timeout-minutes']);
  });

  it('CA-16 — keeps the Playwright traces for 7 days, only after a failure', () => {
    const uploads = Object.values(workflow.jobs)
      .flatMap((job) => job.steps)
      .filter((step) => step.uses?.startsWith('actions/upload-artifact@'));
    expect(uploads).toHaveLength(1);
    expect(e2e.steps).toContain(uploads[0]);
    expect(uploads[0]?.if).toBe('failure()');
    expect(uploads[0]?.with).toEqual({
      name: 'playwright-${{ matrix.project }}',
      path: 'test-results/',
      'retention-days': 7,
    });
  });

  it.each(Object.entries(suites))('%s uses the Node version from .nvmrc', (_name, job) => {
    const setupNode = job.steps.find((step) => step.uses?.startsWith('actions/setup-node@'));
    expect(setupNode?.with?.['node-version-file']).toBe('.nvmrc');
  });

  it('sets only the two public variables, with fake local values, in the static job', () => {
    expect(Object.keys(staticJob.env ?? {}).sort()).toEqual([
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
      'NEXT_PUBLIC_SUPABASE_URL',
    ]);
    expect(staticJob.env?.NEXT_PUBLIC_SUPABASE_URL).toMatch(/^http:\/\/127\.0\.0\.1/);
    for (const job of [database, e2e, verify]) expect(job.env).toBeUndefined();
  });
});

const WORKFLOWS_DIR = new URL('../../.github/workflows/', import.meta.url);
// The closed list of jobs that may do more than read the code (SPEC-025).
const BROADER_PERMISSIONS: Record<string, Record<string, string>> = {
  'check-production.yml/report': { contents: 'read', issues: 'write' },
};
const workflowFiles = readdirSync(WORKFLOWS_DIR).filter((name) => /\.ya?ml$/.test(name));

describe('SPEC-002 CA-4 and SPEC-024 CA-15 — every workflow', () => {
  it('finds the workflows', () => {
    expect(workflowFiles).toContain('ci.yml');
  });

  describe.each(workflowFiles)('%s', (name) => {
    const content = readFileSync(new URL(name, WORKFLOWS_DIR), 'utf8');
    const parsed = z
      .object({
        permissions: z.record(z.string(), z.string()).optional(),
        jobs: z.record(
          z.string(),
          z.object({
            permissions: z.record(z.string(), z.string()).optional(),
            steps: z.array(stepSchema),
          }),
        ),
      })
      .parse(parse(content));

    const actions = Object.values(parsed.jobs)
      .flatMap((job) => job.steps)
      .filter((step) => step.uses !== undefined);

    it('pins actions by commit SHA', () => {
      expect(actions.length).toBeGreaterThan(0);
      for (const step of actions) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
    });

    it('never leaves the token in the checkout', () => {
      for (const step of actions) {
        if (step.uses?.startsWith('actions/checkout@')) {
          expect(step.with?.['persist-credentials']).toBe(false);
        }
      }
    });

    it('does not filter by path, which would leave a required check pending', () => {
      expect(content).not.toMatch(/^\s*paths(-ignore)?:/m);
    });

    it('does not use pull_request_target', () => {
      expect(content).not.toContain('pull_request_target');
    });

    it('references no secret besides the implicit GITHUB_TOKEN', () => {
      const references = [...content.matchAll(/secrets(?:\.|\[\s*['"])([A-Za-z0-9_]+)/g)].map(
        (m) => m[1],
      );
      expect(references.filter((secret) => secret !== 'GITHUB_TOKEN')).toEqual([]);
    });

    it('declares permissions: contents: read and nothing broader', () => {
      expect(parsed.permissions).toEqual({ contents: 'read' });
      for (const [job, { permissions }] of Object.entries(parsed.jobs)) {
        const allowed = BROADER_PERMISSIONS[`${name}/${job}`] ?? { contents: 'read' };
        if (permissions) expect(permissions).toEqual(allowed);
      }
    });
  });
});
