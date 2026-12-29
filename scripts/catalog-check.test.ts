import { describe, expect, it, vi } from 'vitest';
import { catalogCheck, describeReport } from './catalog-check.ts';
import type { ExamEntry, LoadedCatalog } from './catalog/catalog-schema.ts';

const TODAY = '2027-03-31';

const exam = (id: string, fields: Partial<ExamEntry> = {}) => ({
  file: `data/catalog/exams/${id}.json`,
  exam: {
    id,
    revision: 1,
    courts: ['trt99'],
    year: 2027,
    exam_board: null,
    status: 'authorized',
    notice_url: null,
    source_url: `https://www.example.com/${id}`,
    verified_at: TODAY,
    positions: [],
    notes: [],
    ...fields,
  } satisfies ExamEntry,
});

const catalogOf = (...exams: LoadedCatalog['exams'][number][]): LoadedCatalog => ({
  examBoards: [],
  rubrics: [],
  courts: [],
  positions: [],
  topics: [],
  legacyExams: {},
  exams,
});

const networkError = (code: string) => new TypeError('fetch failed', { cause: { code } });

function fakeFetch(answers: Record<string, number | Error>) {
  return vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
    const answer = answers[url] ?? 200;
    if (answer instanceof Error) throw answer;
    return new Response(null, { status: answer });
  });
}

const run = async (catalog: LoadedCatalog, answers: Record<string, number | Error> = {}) => {
  const fetch = fakeFetch(answers);
  const { lines, code } = describeReport(await catalogCheck(catalog, { fetch, today: TODAY }));
  return { fetch, code, output: lines.join('\n') };
};

describe('SPEC-008 CA-24 — catalog:check', () => {
  it('accepts 2xx and 3xx and ends with 0', async () => {
    const { code, output } = await run(catalogOf(exam('a'), exam('b')), {
      'https://www.example.com/b': 302,
    });

    expect(code).toBe(0);
    expect(output).toBe('2 links conferidos, nenhum problema.');
  });

  it('lists the links that fail, with the reason and the field, and ends with 1', async () => {
    const notice = 'https://www.example.com/edital.pdf';
    const { code, output } = await run(
      catalogOf(
        exam('a', { status: 'notice_published', notice_url: notice }),
        exam('b'),
        exam('c'),
        exam('ok'),
      ),
      {
        [notice]: 404,
        'https://www.example.com/b': networkError('UNABLE_TO_VERIFY_LEAF_SIGNATURE'),
        'https://www.example.com/c': new DOMException('timed out', 'TimeoutError'),
      },
    );

    expect(code).toBe(1);
    expect(output).toContain(`- a.notice_url: status 404\n  ${notice}`);
    expect(output).toContain('- b.source_url: falha de conexão (UNABLE_TO_VERIFY_LEAF_SIGNATURE)');
    expect(output).toContain('- c.source_url: sem resposta em 10 s');
    expect(output).not.toContain('- ok.');
  });

  it('checks an address used twice only once and names both uses', async () => {
    const shared = 'https://www.example.com/concursos';
    const { fetch, output } = await run(
      catalogOf(exam('a', { source_url: shared }), exam('b', { source_url: shared })),
      { [shared]: 500 },
    );

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(output).toContain('- a.source_url, b.source_url: status 500');
  });

  it('checks every link when there are more than one batch of them', async () => {
    const { fetch, output } = await run(
      catalogOf(...Array.from({ length: 14 }, (_, index) => exam(`exam_${index}`))),
    );

    expect(fetch).toHaveBeenCalledTimes(14);
    expect(output).toContain('14 links conferidos');
  });

  it('gives each request a time limit', async () => {
    const { fetch } = await run(catalogOf(exam('a')));

    expect(fetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('lists the exams verified more than 90 days ago and ends with 1', async () => {
    const { code, output } = await run(
      catalogOf(
        exam('at_limit', { verified_at: '2026-12-31' }),
        exam('stale', { verified_at: '2026-12-30' }),
      ),
    );

    expect(code).toBe(1);
    expect(output).toContain('- stale: conferido há 91 dias');
    expect(output).not.toContain('at_limit');
  });

  it('ends with 2 when no server answers at all', async () => {
    const { code, output } = await run(catalogOf(exam('a'), exam('b')), {
      'https://www.example.com/a': networkError('ENOTFOUND'),
      'https://www.example.com/b': networkError('ENOTFOUND'),
    });

    expect(code).toBe(2);
    expect(output).toBe('Sem acesso à rede.');
  });
});
