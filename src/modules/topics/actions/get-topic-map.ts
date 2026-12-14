import { getRetentionByTopic } from '@/modules/review';
import type { DbClient } from '@/shared/supabase';
import { readTopicMapSource, type LoadResult } from '../data/topics-repository';
import {
  buildTopicDetail,
  buildTopicMap,
  type Exam,
  type TopicDetail,
  type TopicMap,
  type TopicMapQuery,
  type TopicMapSource,
} from '../domain';

// Server-side readers, deliberately without 'use server': they are not callable from the client (P-9).

async function readSourceWithRetention(
  client: DbClient,
  userId: string,
  now: Date,
): Promise<LoadResult<TopicMapSource>> {
  const [source, retention] = await Promise.all([
    readTopicMapSource(client, userId),
    getRetentionByTopic(client, userId, now),
  ]);
  if (!source.ok) return source;
  if (!retention.ok) return retention;
  return { ok: true, value: { ...source.value, averageRetention: retention.value } };
}

export async function getTopicMap(
  client: DbClient,
  userId: string,
  query: TopicMapQuery,
  now: Date = new Date(),
): Promise<LoadResult<TopicMap>> {
  const source = await readSourceWithRetention(client, userId, now);
  if (!source.ok) return source;
  return { ok: true, value: buildTopicMap(source.value, query) };
}

/** `value: null` means the topic does not exist (the page answers 404). */
export async function getTopicDetail(
  client: DbClient,
  userId: string,
  topicId: string,
  now: Date = new Date(),
): Promise<LoadResult<{ entry: TopicDetail; exams: ReadonlyArray<Exam> } | null>> {
  const source = await readSourceWithRetention(client, userId, now);
  if (!source.ok) return source;
  const entry = buildTopicDetail(source.value, topicId);
  if (entry === null) return { ok: true, value: null };
  return { ok: true, value: { entry, exams: entry.priority.contributions.map((c) => c.exam) } };
}
