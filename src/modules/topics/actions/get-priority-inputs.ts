import type { DbClient } from '@/shared/supabase';
import { readPriorityInputsSource } from '../data/priority-inputs-repository';
import type { LoadResult } from '../data/topics-repository';
import {
  applyExamWeights,
  type BoardExam,
  type Incidence,
  type PriorityTopic,
  type TopicPriorityInputs,
} from '../domain';

/** Assignable to TopicPriorityInputs; exams carry the user's effective weights (SPEC-005). */
export type PriorityInputs = TopicPriorityInputs & {
  topics: ReadonlyArray<PriorityTopic>;
  exams: ReadonlyArray<BoardExam>;
  incidences: ReadonlyArray<Incidence>;
};

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

/** Topics (with courtOnly and recencyWindowYears), exams with board and effective weight, incidences. */
export async function getPriorityInputs(
  client: DbClient,
  userId: string,
): Promise<LoadResult<PriorityInputs>> {
  const source = await readPriorityInputsSource(client, userId);
  if (!source.ok) return source;
  const { topics, exams, incidences, weightOverrides } = source.value;

  const effective = new Map(
    applyExamWeights(exams, weightOverrides).exams.map((exam) => [exam.id, exam.targetWeight]),
  );
  return {
    ok: true,
    value: {
      topics,
      exams: exams.map((exam) => ({
        ...exam,
        targetWeight: effective.get(exam.id) ?? exam.targetWeight,
      })),
      incidences,
    },
  };
}
