import { isAbsolute, relative, resolve } from 'node:path';
import type { CommandRunner } from '../command-runner.ts';

/** True when the path would be committed: exam content never goes into the public repository (ADR-025). */
export function createIsVersioned(repoRoot: string, run: CommandRunner) {
  return async (path: string): Promise<boolean> => {
    const target = resolve(path);
    const fromRoot = relative(repoRoot, target);
    if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) return false;
    const ignored = await run('git', ['check-ignore', '-q', '--no-index', fromRoot], {
      cwd: repoRoot,
    });
    return ignored.code !== 0;
  };
}
