// Checks the links and the verification dates of the catalog (SPEC-008, CA-24). Local only: it depends on third parties.
import { fileURLToPath } from 'node:url';
import { staleExams, type StaleExam } from '../src/modules/catalog/domain/stale-exams.ts';
import { calendarDate } from '../src/modules/questions/domain/calendar.ts';
import type { LoadedCatalog } from './catalog/catalog-schema.ts';
import { loadCatalog } from './catalog/load-catalog.ts';

export const MAX_AGE_DAYS = 90;
const TIMEOUT_MS = 10_000;
/** Links checked at the same time: enough to be quick without hammering a court site. */
const CONCURRENCY = 6;

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

type LinkResult =
  { url: string; ok: true } | { url: string; ok: false; answered: boolean; reason: string };

export type BrokenLink = { url: string; usedBy: ReadonlyArray<string>; reason: string };
export type CatalogCheckReport =
  | { kind: 'offline' }
  | {
      kind: 'checked';
      linkCount: number;
      brokenLinks: ReadonlyArray<BrokenLink>;
      staleExams: ReadonlyArray<StaleExam>;
    };

/** Each address once, with every field that uses it. */
function collectLinks(catalog: LoadedCatalog): Map<string, string[]> {
  const links = new Map<string, string[]>();
  for (const { exam } of catalog.exams) {
    for (const field of ['notice_url', 'source_url'] as const) {
      const url = exam[field];
      if (url !== null) links.set(url, [...(links.get(url) ?? []), `${exam.id}.${field}`]);
    }
  }
  return links;
}

function describeFailure(error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError') return 'sem resposta em 10 s';
  const cause = error instanceof Error ? error.cause : undefined;
  const code =
    typeof cause === 'object' && cause !== null && 'code' in cause
      ? ` (${String(cause.code)})`
      : '';
  return `falha de conexão${code}`;
}

async function checkLink(url: string, fetchFn: FetchFn): Promise<LinkResult> {
  try {
    const response = await fetchFn(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // Only the status matters; a notice can have dozens of megabytes.
    await response.body?.cancel();
    if (response.status >= 200 && response.status < 400) return { url, ok: true };
    return { url, ok: false, answered: true, reason: `status ${response.status}` };
  } catch (error) {
    return { url, ok: false, answered: false, reason: describeFailure(error) };
  }
}

export async function catalogCheck(
  catalog: LoadedCatalog,
  deps: { fetch: FetchFn; today: string },
): Promise<CatalogCheckReport> {
  const links = collectLinks(catalog);
  const urls = [...links.keys()];
  const results: LinkResult[] = [];
  for (let index = 0; index < urls.length; index += CONCURRENCY) {
    const batch = urls.slice(index, index + CONCURRENCY);
    results.push(...(await Promise.all(batch.map((url) => checkLink(url, deps.fetch)))));
  }

  // No server answered at all: the problem is this machine's network, not the links.
  if (results.length > 0 && results.every((result) => !result.ok && !result.answered)) {
    return { kind: 'offline' };
  }

  return {
    kind: 'checked',
    linkCount: urls.length,
    brokenLinks: results.flatMap((result) =>
      result.ok
        ? []
        : [{ url: result.url, usedBy: links.get(result.url) ?? [], reason: result.reason }],
    ),
    staleExams: staleExams(
      catalog.exams.map(({ exam }) => ({ id: exam.id, verifiedAt: exam.verified_at })),
      deps.today,
      MAX_AGE_DAYS,
    ),
  };
}

export function describeReport(report: CatalogCheckReport): { lines: string[]; code: 0 | 1 | 2 } {
  if (report.kind === 'offline') return { lines: ['Sem acesso à rede.'], code: 2 };

  const lines: string[] = [];
  if (report.brokenLinks.length > 0) {
    lines.push('Links com problema:');
    for (const link of report.brokenLinks) {
      lines.push(`- ${link.usedBy.join(', ')}: ${link.reason}`, `  ${link.url}`);
    }
  }
  if (report.staleExams.length > 0) {
    lines.push(`Concursos sem conferência há mais de ${MAX_AGE_DAYS} dias:`);
    for (const exam of report.staleExams) {
      const age =
        exam.ageDays === null ? 'sem data de conferência' : `conferido há ${exam.ageDays} dias`;
      lines.push(`- ${exam.examId}: ${age}`);
    }
  }
  const problems = report.brokenLinks.length + report.staleExams.length;
  lines.push(
    problems === 0
      ? `${report.linkCount} links conferidos, nenhum problema.`
      : `${report.linkCount} links conferidos: ${report.brokenLinks.length} com problema; ${report.staleExams.length} concursos a conferir de novo.`,
  );
  return { lines, code: problems === 0 ? 0 : 1 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const today = calendarDate(new Date());
    const { lines, code } = describeReport(await catalogCheck(loadCatalog(), { fetch, today }));
    for (const line of lines) console.log(line);
    process.exitCode = code;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
