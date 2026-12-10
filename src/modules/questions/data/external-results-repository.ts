import type { DbClient } from '@/shared/supabase';
import type { ExternalResultInput } from '../domain';
import { LOAD_FAILED, type LoadResult } from './reference-catalog';

export const RECENT_EXTERNAL_RESULTS = 50;
const PAGE_SIZE = 1000;

export type StoredExternalResult = ExternalResultInput & { id: string; createdAt: Date };

export type VolumeInputs = {
  /** One per answers row, blanks included. */
  inAppAnsweredAt: ReadonlyArray<Date>;
  external: ReadonlyArray<{ answeredOn: string; questionCount: number }>;
};

const RESULT_COLUMNS =
  'id, topic_id, exam_board_id, platform, question_count, correct_count, guessed_correct_count, answered_on, created_at';

type ResultRow = {
  id: string;
  topic_id: string;
  exam_board_id: string | null;
  platform: string | null;
  question_count: number;
  correct_count: number;
  guessed_correct_count: number;
  answered_on: string;
  created_at: string;
};

function toResult(row: ResultRow): StoredExternalResult {
  return {
    id: row.id,
    topicId: row.topic_id,
    examBoardId: row.exam_board_id,
    platform: row.platform,
    questionCount: row.question_count,
    correctCount: row.correct_count,
    guessedCorrectCount: row.guessed_correct_count,
    answeredOn: row.answered_on,
    createdAt: new Date(row.created_at),
  };
}

export async function insertExternalResult(
  client: DbClient,
  userId: string,
  input: ExternalResultInput,
): Promise<{ ok: true; id: string } | { ok: false; error: 'write_failed' }> {
  try {
    const { data, error } = await client
      .from('external_results')
      .insert({
        user_id: userId,
        topic_id: input.topicId,
        exam_board_id: input.examBoardId,
        platform: input.platform,
        question_count: input.questionCount,
        correct_count: input.correctCount,
        guessed_correct_count: input.guessedCorrectCount,
        answered_on: input.answeredOn,
      })
      .select('id')
      .single();
    if (error || !data) {
      console.error('insertExternalResult: write failed', error);
      return { ok: false, error: 'write_failed' };
    }
    return { ok: true, id: data.id };
  } catch (error) {
    console.error('insertExternalResult: unexpected failure', error);
    return { ok: false, error: 'write_failed' };
  }
}

/** The user's 50 most recent results: newest answered_on first, then newest created (CA-59). */
export async function readRecentExternalResults(
  client: DbClient,
  userId: string,
): Promise<LoadResult<StoredExternalResult[]>> {
  try {
    const { data, error } = await client
      .from('external_results')
      .select(RESULT_COLUMNS)
      .eq('user_id', userId)
      .order('answered_on', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(RECENT_EXTERNAL_RESULTS);
    if (error || !data) {
      console.error('readRecentExternalResults: read failed', error);
      return LOAD_FAILED;
    }
    return { ok: true, value: data.map(toResult) };
  } catch (error) {
    console.error('readRecentExternalResults: unexpected failure', error);
    return LOAD_FAILED;
  }
}

/** `value: null` when the result does not exist or belongs to another user (RLS). */
export async function readExternalResult(
  client: DbClient,
  userId: string,
  id: string,
): Promise<LoadResult<StoredExternalResult | null>> {
  try {
    const { data, error } = await client
      .from('external_results')
      .select(RESULT_COLUMNS)
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      console.error('readExternalResult: read failed', error);
      return LOAD_FAILED;
    }
    return { ok: true, value: data ? toResult(data) : null };
  } catch (error) {
    console.error('readExternalResult: unexpected failure', error);
    return LOAD_FAILED;
  }
}

/** `deleted: false` when nothing matched: missing id or another user's row (CA-60). */
export async function deleteExternalResult(
  client: DbClient,
  userId: string,
  id: string,
): Promise<{ ok: true; deleted: boolean } | { ok: false; error: 'write_failed' }> {
  try {
    const { data, error } = await client
      .from('external_results')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .select('id');
    if (error || !data) {
      console.error('deleteExternalResult: write failed', error);
      return { ok: false, error: 'write_failed' };
    }
    return { ok: true, deleted: data.length > 0 };
  } catch (error) {
    console.error('deleteExternalResult: unexpected failure', error);
    return { ok: false, error: 'write_failed' };
  }
}

/** Platforms the user already typed, for the datalist suggestions; alphabetical, distinct. */
export async function readKnownPlatforms(
  client: DbClient,
  userId: string,
): Promise<LoadResult<string[]>> {
  try {
    const { data, error } = await client
      .from('external_results')
      .select('platform')
      .eq('user_id', userId)
      .not('platform', 'is', null)
      .order('platform')
      .limit(PAGE_SIZE);
    if (error || !data) {
      console.error('readKnownPlatforms: read failed', error);
      return LOAD_FAILED;
    }
    const platforms = data.flatMap((row) => (row.platform === null ? [] : [row.platform]));
    return { ok: true, value: [...new Set(platforms)] };
  } catch (error) {
    console.error('readKnownPlatforms: unexpected failure', error);
    return LOAD_FAILED;
  }
}

/**
 * Answer instants since `answeredSince` and external results since `answeredOnSince` (a calendar
 * day), paginated; the domain cuts the exact 7- and 30-day windows (summarizeVolume).
 */
export async function readVolumeInputs(
  client: DbClient,
  userId: string,
  since: { answeredSince: Date; answeredOnSince: string },
): Promise<LoadResult<VolumeInputs>> {
  try {
    const inAppAnsweredAt: Date[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await client
        .from('answers')
        .select('answered_at')
        .eq('user_id', userId)
        .gte('answered_at', since.answeredSince.toISOString())
        .order('answered_at', { ascending: false })
        .order('id')
        .range(from, from + PAGE_SIZE - 1);
      if (error || !data) {
        console.error('readVolumeInputs: answers read failed', error);
        return LOAD_FAILED;
      }
      inAppAnsweredAt.push(...data.map((row) => new Date(row.answered_at)));
      if (data.length < PAGE_SIZE) break;
    }

    const external: Array<{ answeredOn: string; questionCount: number }> = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await client
        .from('external_results')
        .select('answered_on, question_count')
        .eq('user_id', userId)
        .gte('answered_on', since.answeredOnSince)
        .order('answered_on', { ascending: false })
        .order('id')
        .range(from, from + PAGE_SIZE - 1);
      if (error || !data) {
        console.error('readVolumeInputs: external results read failed', error);
        return LOAD_FAILED;
      }
      external.push(
        ...data.map((row) => ({ answeredOn: row.answered_on, questionCount: row.question_count })),
      );
      if (data.length < PAGE_SIZE) break;
    }
    return { ok: true, value: { inAppAnsweredAt, external } };
  } catch (error) {
    console.error('readVolumeInputs: unexpected failure', error);
    return LOAD_FAILED;
  }
}
