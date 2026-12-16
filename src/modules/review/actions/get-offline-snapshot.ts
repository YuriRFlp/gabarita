import type { DbClient } from '@/shared/supabase';
import {
  readCardContents,
  readFsrsSettings,
  readLastAnswers,
  readReviewableCards,
  readTodayNewLogs,
  type LoadResult,
} from '../data/review-repository';
import { countNewIntroducedToday, selectSnapshotCards, studyDayStart } from '../domain';
import {
  OFFLINE_SNAPSHOT_VERSION,
  serializeStoredCard,
  type OfflineSnapshot,
  type OfflineSnapshotCard,
} from './offline-snapshot-schema';
import { toReviewBack, toReviewFront } from './review-screen';

// Server-side reader, deliberately without 'use server': only GET /api/review/snapshot calls it.

/**
 * What a device needs to review offline until the end of tomorrow (SPEC-021 § 5.2). Reads only:
 * the pending cards of fresh answers are created by /review, which downloads the snapshot.
 */
export async function getOfflineSnapshot(
  client: DbClient,
  userId: string,
  now: Date,
): Promise<LoadResult<OfflineSnapshot>> {
  const [cards, logs, settings] = await Promise.all([
    readReviewableCards(client, userId),
    readTodayNewLogs(client, userId, studyDayStart(now)),
    readFsrsSettings(client, userId),
  ]);
  if (!cards.ok) return cards;
  if (!logs.ok) return logs;
  if (!settings.ok) return settings;

  const selected = selectSnapshotCards({
    cards: cards.value,
    newIntroducedToday: countNewIntroducedToday(logs.value, now),
    newCardsPerDay: settings.value.newCardsPerDay,
    now,
  });
  const contents = await readCardContents(
    client,
    userId,
    selected.map((card) => card.id),
  );
  if (!contents.ok) return contents;
  const questionIds = [...contents.value.values()].flatMap((content) =>
    content.type === 'question' ? [content.id] : [],
  );
  const lastAnswers = await readLastAnswers(client, userId, questionIds);
  if (!lastAnswers.ok) return lastAnswers;

  const entries: OfflineSnapshotCard[] = [];
  for (const card of selected) {
    // A card deleted between the two reads is simply left out.
    const content = contents.value.get(card.id);
    if (!content) continue;
    const lastAnswer =
      content.type === 'question' ? (lastAnswers.value.get(content.id) ?? null) : null;
    entries.push({
      card: serializeStoredCard(card),
      front: toReviewFront(content),
      back: toReviewBack(content, lastAnswer),
    });
  }

  return {
    ok: true,
    value: {
      version: OFFLINE_SNAPSHOT_VERSION,
      userId,
      generatedAt: now.toISOString(),
      settings: settings.value,
      todayNewLogs: logs.value.map((log) => ({ reviewedAt: log.reviewedAt.toISOString() })),
      cards: entries,
    },
  };
}
