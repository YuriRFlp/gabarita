// Shape of the catalog and taxonomy JSON: one source of truth for the validation, the seed and the tests (SPEC-008).
import { z } from 'zod';
import {
  COURT_SPHERES,
  EXAM_SHIFTS,
  EXAM_STATUSES,
  JUSTICE_BRANCHES,
  MACRO_REGIONS,
  POSITION_LEVELS,
  SPECIALTY_FAMILIES,
} from '../../src/modules/catalog/domain/catalog-types.ts';

const id = z.string().regex(/^[a-z0-9_]{1,64}$/, 'deve ter só letras minúsculas, números e _');
const isoDate = z.iso.date('deve ser uma data AAAA-MM-DD válida');
const uf = z.enum(
  // prettier-ignore
  ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ',
    'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'],
  { error: 'deve ser uma UF' },
);
const year = z.number().int().min(2000).max(2100);
/** Upper limits follow the column types, so the database never refuses or rounds what passed here. */
const SMALLINT_MAX = 32_767;
const money = z.number().positive().max(99_999_999.99).multipleOf(0.01, {
  error: 'deve ter no máximo 2 casas decimais',
});
const url = z.url({ protocol: /^https?$/, error: 'deve ser um link http ou https' });
const json = z.record(z.string(), z.unknown());

export const examBoardsFileSchema = z.array(
  z.strictObject({
    id,
    name: z.string().min(2),
    default_format: z.enum(['multiple_choice', 'true_false']),
    wrong_answer_penalty: z.number().min(0).max(1),
  }),
);

export const rubricsFileSchema = z.array(
  z.strictObject({ id, exam_board: id, type: z.string().min(1), definition: json }),
);

export const courtsFileSchema = z.array(
  z.strictObject({
    id,
    acronym: z.string().min(2),
    name: z.string().min(5),
    sphere: z.enum(COURT_SPHERES),
    branch: z.enum(JUSTICE_BRANCHES),
    judicial_region: z.number().int().positive().max(SMALLINT_MAX).nullable(),
    macro_region: z.enum(MACRO_REGIONS).nullable(),
    seat_state: uf,
    seat_city: z.string().min(2),
    states: z.array(uf),
    national: z.boolean(),
    verified_at: isoDate,
    source_url: url.optional(),
    it_notice: z.literal('none_known').optional(),
  }),
);

export const positionsFileSchema = z.array(
  z.strictObject({
    id,
    level: z.enum(POSITION_LEVELS),
    specialty: z.string().min(2),
    family: z.enum(SPECIALTY_FAMILIES),
  }),
);

export const topicsFileSchema = z.strictObject({
  version: z.string().min(1),
  topics: z.array(
    z.strictObject({
      id,
      category: z.enum(['specific', 'general']),
      name: z.string().min(2),
      profile: z.enum(['systems', 'infra', 'common']).nullable(),
      phase: z.enum(['pre_notice', 'post_notice']),
      court_only: z.boolean(),
      recency_window_years: z.number().int().positive().nullable(),
      subtopics: z.array(z.strictObject({ key: id, name: z.string().min(1) })).min(1),
    }),
  ),
});

const incidenceValue = z.union([z.literal(0), z.literal(0.5), z.literal(1)], {
  error: 'deve ser 0, 0,5 ou 1',
});

export const examFileSchema = z.strictObject({
  id,
  revision: z.number().int().min(1).max(SMALLINT_MAX),
  courts: z.array(id).min(1),
  year: year.nullable(),
  exam_board: id.nullable(),
  status: z.enum(EXAM_STATUSES),
  notice_url: url.nullable(),
  source_url: url,
  verified_at: isoDate,
  positions: z.array(
    z.strictObject({
      id,
      position: id,
      notice_title: z.string().min(5),
      initial_salary: z.strictObject({ amount: money, year }).nullable(),
      exam_date: isoDate.nullable(),
      exam_shift: z.enum(EXAM_SHIFTS).nullable(),
      duration_min: z.number().int().positive().nullable(),
      objective: json.nullable(),
      // `rubric: null` states that the notice has no criteria; leaving it out is an error.
      essay: z.looseObject({ type: z.string().min(1), rubric: id.nullable() }).nullable(),
      incidence: z.record(z.string(), incidenceValue).optional(),
      incidence_basis: z.strictObject({ from: id }).optional(),
      source_note: z.string().optional(),
    }),
  ),
  notes: z.array(z.string()).default([]),
});

/** Columns the current readers still need for the 14 original exams; leaves in the contraction (SPEC-008 phase C). */
export const legacyExamsFileSchema = z.record(
  id,
  z.strictObject({
    court_label: z.string().min(2),
    target_weight: z.number().min(0).max(1),
    exam_position: id,
  }),
);

export type ExamBoardEntry = z.infer<typeof examBoardsFileSchema>[number];
export type RubricEntry = z.infer<typeof rubricsFileSchema>[number];
export type CourtEntry = z.infer<typeof courtsFileSchema>[number];
export type PositionEntry = z.infer<typeof positionsFileSchema>[number];
export type TopicEntry = z.infer<typeof topicsFileSchema>['topics'][number];
export type ExamEntry = z.infer<typeof examFileSchema>;
export type ExamPositionEntry = ExamEntry['positions'][number];
export type LegacyExams = z.infer<typeof legacyExamsFileSchema>;

export type LoadedCatalog = {
  examBoards: ReadonlyArray<ExamBoardEntry>;
  rubrics: ReadonlyArray<RubricEntry>;
  courts: ReadonlyArray<CourtEntry>;
  positions: ReadonlyArray<PositionEntry>;
  topics: ReadonlyArray<TopicEntry>;
  /** `file` is the path the exam came from, for the messages. */
  exams: ReadonlyArray<{ file: string; exam: ExamEntry }>;
  legacyExams: LegacyExams;
};
