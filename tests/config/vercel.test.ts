import { readFileSync } from 'node:fs';
import { matchesGlob } from 'node:path';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const vercelSchema = z.object({
  regions: z.array(z.string()),
  git: z.object({ deploymentEnabled: z.record(z.string(), z.boolean()) }),
});

const config = vercelSchema.parse(
  JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')),
);

describe('CA-1 — vercel.json', () => {
  it('runs the functions in a single region, gru1', () => {
    expect(config.regions).toEqual(['gru1']);
  });

  it('enables deployment only for the main branch', () => {
    const enabled = Object.entries(config.git.deploymentEnabled)
      .filter(([, value]) => value)
      .map(([branch]) => branch);
    expect(enabled).toEqual(['main']);
  });

  // Vercel's rules: minimatch patterns, one `true` is enough, and a branch without a rule deploys.
  function deploys(branch: string): boolean {
    const rules = Object.entries(config.git.deploymentEnabled).filter(([pattern]) =>
      matchesGlob(branch, pattern),
    );
    return rules.length === 0 || rules.some(([, enabled]) => enabled);
  }

  it.each([
    ['main', true],
    ['fix', false],
    ['feat/spec-025-production-check', false],
    ['tmp/a/b', false],
  ])('deploys %s: %s', (branch, expected) => {
    expect(deploys(branch)).toBe(expected);
  });
});
