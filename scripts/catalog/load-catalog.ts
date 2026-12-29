// Reads data/catalog and data/taxonomy and checks the shape of each file (SPEC-008, CA-6).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { z } from 'zod';
import {
  courtsFileSchema,
  examBoardsFileSchema,
  examFileSchema,
  legacyExamsFileSchema,
  positionsFileSchema,
  rubricsFileSchema,
  topicsFileSchema,
  type LoadedCatalog,
} from './catalog-schema.ts';
import { validateCatalog, type CatalogIssue } from './validate-catalog.ts';

export const REPOSITORY_ROOT = fileURLToPath(new URL('../../', import.meta.url));

const EXAMS_DIR = 'data/catalog/exams';

/** Parsed JSON by path relative to the repository root. */
export type CatalogFiles = Record<string, unknown>;

export class CatalogError extends Error {
  readonly issues: ReadonlyArray<CatalogIssue>;
  constructor(issues: ReadonlyArray<CatalogIssue>) {
    super(issues.map((issue) => `${issue.file} · ${issue.path}: ${issue.message}`).join('\n'));
    this.name = 'CatalogError';
    this.issues = issues;
  }
}

/** A syntax error alone does not say which file is broken. */
export function parseJsonFile(file: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CatalogError([{ file, path: '(raiz)', message: `JSON inválido: ${message}` }]);
  }
}

export function readCatalogFiles(root = REPOSITORY_ROOT): CatalogFiles {
  const paths = [
    'data/catalog/exam_boards.json',
    'data/catalog/rubrics.json',
    'data/catalog/courts.json',
    'data/catalog/positions.json',
    'data/catalog/legacy/exams.json',
    'data/taxonomy/topics.json',
    ...readdirSync(join(root, EXAMS_DIR))
      .filter((name) => name.endsWith('.json'))
      .sort()
      .map((name) => `${EXAMS_DIR}/${name}`),
  ];
  return Object.fromEntries(
    paths.map((path) => [path, parseJsonFile(path, readFileSync(join(root, path), 'utf8'))]),
  );
}

/** Shape first, then the rules between files: a rule can only be checked on files with a valid shape. */
export function parseCatalog(files: CatalogFiles): LoadedCatalog {
  const issues: CatalogIssue[] = [];
  function parse<S extends z.ZodType>(file: string, schema: S): z.infer<S> {
    const result = schema.safeParse(files[file]);
    if (result.success) return result.data;
    for (const issue of result.error.issues) {
      issues.push({ file, path: issue.path.join('.') || '(raiz)', message: issue.message });
    }
    return undefined as z.infer<S>;
  }

  const catalog: LoadedCatalog = {
    examBoards: parse('data/catalog/exam_boards.json', examBoardsFileSchema),
    rubrics: parse('data/catalog/rubrics.json', rubricsFileSchema),
    courts: parse('data/catalog/courts.json', courtsFileSchema),
    positions: parse('data/catalog/positions.json', positionsFileSchema),
    legacyExams: parse('data/catalog/legacy/exams.json', legacyExamsFileSchema),
    topics: parse('data/taxonomy/topics.json', topicsFileSchema)?.topics,
    exams: Object.keys(files)
      .filter((path) => path.startsWith(`${EXAMS_DIR}/`))
      .map((file) => ({ file, exam: parse(file, examFileSchema) })),
  };
  if (issues.length === 0) issues.push(...validateCatalog(catalog));
  if (issues.length > 0) throw new CatalogError(issues);
  return catalog;
}

export function loadCatalog(root = REPOSITORY_ROOT): LoadedCatalog {
  return parseCatalog(readCatalogFiles(root));
}
