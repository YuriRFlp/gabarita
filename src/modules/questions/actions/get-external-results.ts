import { z } from 'zod';
import { getPriorityInputs } from '@/modules/topics';
import type { DbClient } from '@/shared/supabase';
import {
  readExternalResult,
  readKnownPlatforms,
  readRecentExternalResults,
  readVolumeInputs,
  type StoredExternalResult,
} from '../data/external-results-repository';
import { readExamBoards, type ExamBoard, type LoadResult } from '../data/reference-catalog';
import {
  addDays,
  calendarDate,
  externalFirmCorrect,
  rankTechnicalTopics,
  summarizeVolume,
  type VolumeSummary,
} from '../domain';
import { formatQuestionCount } from './display';

// Server-side reader, deliberately without 'use server': not callable from the client (P-9).

const VOLUME_DAYS = 30;
const DAY_MS = 86_400_000;

export type ExternalResultEntry = StoredExternalResult & {
  topicName: string;
  /** null = "—" (not informed). */
  examBoardName: string | null;
  firmCorrect: number;
};

export type ExternalResults = {
  volume: VolumeSummary;
  /** The 50 most recent, newest first (CA-59). */
  results: ReadonlyArray<ExternalResultEntry>;
  /** Technical topics by priority (CA-59). */
  topics: ReadonlyArray<{ id: string; name: string }>;
  /** The form adds "Não informada" first. */
  examBoards: ReadonlyArray<ExamBoard>;
  /** Datalist suggestions. */
  platforms: ReadonlyArray<string>;
  /** ?topic= prefills the topic when it is technical; the date defaults to today in Brasília. */
  defaults: { topicId: string | null; answeredOn: string };
  /** "Resultado registrado: 20 questões de Banco de dados" or "Lançamento excluído". */
  notice: string | null;
  /** ?confirm=delete&id=: the listed result to confirm deleting (CA-60). */
  confirmDelete: ExternalResultEntry | null;
  /** ?confirm=delete&id= names no result among the listed (most recent) entries (CA-60). */
  confirmNotFound: boolean;
};

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Answers since the start of the 30-day window, with a day of slack for the time zone. */
export async function readVolume(
  client: DbClient,
  userId: string,
  now: Date,
): Promise<LoadResult<VolumeSummary>> {
  const inputs = await readVolumeInputs(client, userId, {
    answeredSince: new Date(now.getTime() - (VOLUME_DAYS + 1) * DAY_MS),
    answeredOnSince: addDays(calendarDate(now), -(VOLUME_DAYS - 1)),
  });
  if (!inputs.ok) return inputs;
  return { ok: true, value: summarizeVolume(inputs.value, now) };
}

/** /questions/external (CA-58 to CA-60). */
export async function getExternalResults(
  client: DbClient,
  userId: string,
  searchParams: Record<string, string | string[] | undefined>,
  now: Date,
): Promise<LoadResult<ExternalResults>> {
  const recordedId = z.uuid().safeParse(single(searchParams.recorded));
  const [inputs, boards, results, platforms, volume, recorded] = await Promise.all([
    getPriorityInputs(client, userId),
    readExamBoards(client),
    readRecentExternalResults(client, userId),
    readKnownPlatforms(client, userId),
    readVolume(client, userId, now),
    recordedId.success
      ? readExternalResult(client, userId, recordedId.data)
      : Promise.resolve({ ok: true as const, value: null }),
  ]);
  if (!inputs.ok) return inputs;
  if (!boards.ok) return boards;
  if (!results.ok) return results;
  if (!platforms.ok) return platforms;
  if (!volume.ok) return volume;
  if (!recorded.ok) return recorded;

  const topicNames = new Map(inputs.value.topics.map((topic) => [topic.id, topic.name]));
  const boardNames = new Map(boards.value.map((board) => [board.id, board.name]));
  const toEntry = (result: StoredExternalResult): ExternalResultEntry => ({
    ...result,
    topicName: topicNames.get(result.topicId) ?? result.topicId,
    examBoardName:
      result.examBoardId === null
        ? null
        : (boardNames.get(result.examBoardId) ?? result.examBoardId),
    firmCorrect: externalFirmCorrect(result),
  });
  const entries = results.value.map(toEntry);
  const topics = rankTechnicalTopics(inputs.value.topics, inputs.value).map(({ id, name }) => ({
    id,
    name,
  }));
  const topicId = single(searchParams.topic);

  let notice: string | null = null;
  if (recorded.value) {
    const entry = toEntry(recorded.value);
    notice = `Resultado registrado: ${formatQuestionCount(entry.questionCount)} de ${entry.topicName}`;
  } else if (single(searchParams.deleted) === '1') {
    notice = 'Lançamento excluído';
  }

  const confirmId = single(searchParams.confirm) === 'delete' ? single(searchParams.id) : undefined;
  const confirmDelete = entries.find((entry) => entry.id === confirmId) ?? null;
  return {
    ok: true,
    value: {
      volume: volume.value,
      results: entries,
      topics,
      examBoards: boards.value,
      platforms: platforms.value,
      defaults: {
        topicId: topics.some((topic) => topic.id === topicId) ? (topicId ?? null) : null,
        answeredOn: calendarDate(now),
      },
      notice,
      confirmDelete,
      confirmNotFound: confirmId !== undefined && confirmDelete === null,
    },
  };
}
