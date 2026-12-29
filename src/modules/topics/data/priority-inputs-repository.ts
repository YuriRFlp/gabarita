import type { DbClient } from '@/shared/supabase';
import {
  INCIDENCE_VALUES,
  type BoardExam,
  type ExamWeightOverride,
  type Incidence,
  type PriorityTopic,
} from '../domain';
import { selectExams, toBoardExam } from './exam-catalog';
import type { LoadResult } from './topics-repository';

export type PriorityInputsSource = {
  topics: ReadonlyArray<PriorityTopic>;
  /** targetWeight = seed default; the reader applies the user's weights. */
  exams: ReadonlyArray<BoardExam>;
  incidences: ReadonlyArray<Incidence>;
  weightOverrides: ReadonlyArray<ExamWeightOverride>;
};

const LOAD_FAILED = { ok: false, error: 'load_failed' } as const;

/** Topics with their practice filters, exams with their board, incidences and the user's weights. */
export async function readPriorityInputsSource(
  client: DbClient,
  userId: string,
): Promise<LoadResult<PriorityInputsSource>> {
  try {
    const [topics, exams, incidences, weights] = await Promise.all([
      client
        .from('topics')
        .select(
          'id, name, category, profile, phase, sort_order, court_only, recency_window_years, subtopics(id, name, sort_order)',
          { count: 'exact' },
        ),
      selectExams(client),
      client.from('incidences').select('exam_id, topic_id, value', { count: 'exact' }),
      client
        .from('exam_weights')
        .select('exam_id, weight', { count: 'exact' })
        .eq('user_id', userId),
    ]);

    const failure = topics.error ?? exams.error ?? incidences.error ?? weights.error;
    if (failure || !topics.data || !exams.data || !incidences.data || !weights.data) {
      console.error('readPriorityInputsSource: read failed', failure);
      return LOAD_FAILED;
    }
    // PostgREST truncates at its row limit without an error; partial inputs would look complete.
    if (
      [topics, exams, incidences, weights].some((result) => result.count !== result.data?.length)
    ) {
      console.error('readPriorityInputsSource: result truncated by the row limit');
      return LOAD_FAILED;
    }

    const mappedIncidences: Incidence[] = [];
    for (const row of incidences.data) {
      const value = INCIDENCE_VALUES.find((allowed) => allowed === row.value);
      if (value === undefined) {
        console.error('readPriorityInputsSource: unexpected incidence value', row);
        return LOAD_FAILED;
      }
      mappedIncidences.push({ examId: row.exam_id, topicId: row.topic_id, value });
    }

    const mappedExams: BoardExam[] = [];
    for (const row of exams.data) {
      const exam = toBoardExam(row);
      if (!exam) {
        console.error('readPriorityInputsSource: exam without board, court or year', row.id);
        return LOAD_FAILED;
      }
      mappedExams.push(exam);
    }

    return {
      ok: true,
      value: {
        topics: topics.data.map((row) => ({
          id: row.id,
          name: row.name,
          category: row.category,
          profile: row.profile,
          phase: row.phase,
          sortOrder: row.sort_order,
          courtOnly: row.court_only,
          recencyWindowYears: row.recency_window_years,
          subtopics: row.subtopics.map((subtopic) => ({
            id: subtopic.id,
            name: subtopic.name,
            sortOrder: subtopic.sort_order,
          })),
        })),
        exams: mappedExams,
        incidences: mappedIncidences,
        weightOverrides: weights.data.map((row) => ({ examId: row.exam_id, weight: row.weight })),
      },
    };
  } catch (error) {
    console.error('readPriorityInputsSource: unexpected failure', error);
    return LOAD_FAILED;
  }
}
