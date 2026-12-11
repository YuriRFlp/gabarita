import { describe, expect, it, vi } from 'vitest';
import { createIsVersioned } from './bank-path.ts';

const run = (code: number) => vi.fn(async () => ({ code, stdout: '', stderr: '' }));

describe('CA-2 — pasta não versionada (ADR-025)', () => {
  it('considera versionado o caminho do repositório que o Git não ignora', async () => {
    expect(await createIsVersioned('/repo', run(1))('/repo/tests/x.json')).toBe(true);
  });

  it('aceita o caminho ignorado pelo Git', async () => {
    expect(await createIsVersioned('/repo', run(0))('/repo/data/x.json')).toBe(false);
  });

  it('aceita o caminho fora do repositório sem consultar o Git', async () => {
    const runner = run(1);

    expect(await createIsVersioned('/repo', runner)('/outro/x.json')).toBe(false);
    expect(runner).not.toHaveBeenCalled();
  });
});
