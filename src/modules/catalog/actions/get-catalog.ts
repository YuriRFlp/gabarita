import type { DbClient } from '@/shared/supabase';
import { readCatalog, readCourtDetail, type LoadResult } from '../data/catalog-repository';
import {
  filterCatalog,
  sortExams,
  sortPositions,
  type CatalogCourtEntry,
  type CatalogFilters,
  type CourtDetail,
} from '../domain';

// Server-side readers, deliberately without 'use server': they are not callable from the client.

export type CatalogListing = {
  /** Courts that match the filters, each with its newest exam first. */
  entries: ReadonlyArray<CatalogCourtEntry>;
  /** The whole catalog, whatever the filters. */
  totals: { courts: number; exams: number; positions: number };
};

const withSortedExams = (entry: CatalogCourtEntry): CatalogCourtEntry => ({
  ...entry,
  exams: sortExams(entry.exams),
});

export async function getCatalog(
  client: DbClient,
  filters: CatalogFilters,
): Promise<LoadResult<CatalogListing>> {
  const result = await readCatalog(client);
  if (!result.ok) return result;
  const all = result.value;
  // A unified exam shows up in each of its courts but counts once.
  const distinct = (ids: string[]) => new Set(ids).size;
  return {
    ok: true,
    value: {
      entries: filterCatalog(all, filters).map(withSortedExams),
      totals: {
        courts: all.length,
        exams: distinct(all.flatMap(({ exams }) => exams.map(({ id }) => id))),
        positions: distinct(all.flatMap(({ positions }) => positions.map(({ id }) => id))),
      },
    },
  };
}

/** `value: null` means the court does not exist (the page answers 404). */
export async function getCourtDetail(
  client: DbClient,
  courtId: string,
): Promise<LoadResult<CourtDetail | null>> {
  const result = await readCourtDetail(client, courtId);
  if (!result.ok) return result;
  if (result.value === null) return { ok: true, value: null };
  const { court, exams, positions } = result.value;
  return {
    ok: true,
    value: { court, exams: sortExams(exams), positions: sortPositions(positions) },
  };
}
