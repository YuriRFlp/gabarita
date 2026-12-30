import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import playwrightConfig from '../../playwright.config';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const trackedFiles = (...patterns: string[]) =>
  execFileSync('git', ['ls-files', '--', ...patterns], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((path) => path !== '');

const linesOf = (path: string) =>
  readFileSync(`${ROOT}/${path}`, 'utf8')
    .split('\n')
    .map((line, index) => ({ at: `${path}:${index + 1}`, line }));

describe('SPEC-024 CA-17 — no suite is skipped in silence', () => {
  const integration = trackedFiles('*.int.test.ts');
  const e2e = trackedFiles('tests/e2e/*.ts');

  it('finds the files', () => {
    expect(integration.length).toBeGreaterThan(0);
    expect(e2e.length).toBeGreaterThan(0);
  });

  it('has no skipped integration test', () => {
    const skipped = integration
      .flatMap(linesOf)
      .filter(({ line }) => /\.(skip|skipIf|runIf|todo)\b/.test(line));
    expect(skipped).toEqual([]);
  });

  it('has no E2E skip that depends on the environment', () => {
    const skipped = e2e
      .flatMap(linesOf)
      .filter(({ line }) => /\.(skip|fixme)\(/.test(line) && line.includes('process.env'));
    expect(skipped).toEqual([]);
  });
});

describe('SPEC-024 CA-18 — Playwright configuration', () => {
  it('does not retry and runs serially, because the tests share one user', () => {
    expect(playwrightConfig.retries).toBe(0);
    expect(playwrightConfig.workers).toBe(1);
    expect(playwrightConfig.fullyParallel).toBe(false);
  });

  it('refuses test.only in the CI', () => {
    const source = readFileSync(`${ROOT}/playwright.config.ts`, 'utf8');
    expect(source).toContain('forbidOnly: !!process.env.CI');
  });
});
