import { listOpenAIRequests, readAIMode, type AIMode, type AIRequestSummary } from '@/modules/ai';
import { getPriorityInputs } from '@/modules/topics';
import type { DbClient } from '@/shared/supabase';
import { readExamBoards, type ExamBoard, type LoadResult } from '../data/reference-catalog';
import { DEFAULT_GENERATED_QUANTITY, rankTechnicalTopics, type QuestionFormat } from '../domain';

// Server-side readers, deliberately without 'use server': not callable from the client (P-9).

/** /questions/import: the AI mode (off hides the button, CA-14) and the open requests to resume. */
export async function getImportStart(
  client: DbClient,
  userId: string,
): Promise<LoadResult<{ aiMode: AIMode; openRequests: ReadonlyArray<AIRequestSummary> }>> {
  const [aiMode, openRequests] = await Promise.all([
    readAIMode(client, userId),
    listOpenAIRequests(client, userId, ['paper_extraction', 'questions']),
  ]);
  if (!aiMode.ok) return aiMode;
  if (!openRequests.ok) return openRequests;
  return { ok: true, value: { aiMode: aiMode.value, openRequests: openRequests.value } };
}

export type GenerationOptions = {
  aiMode: AIMode;
  /** Technical topics by priority, with their subtopics. */
  topics: ReadonlyArray<{
    id: string;
    name: string;
    subtopics: ReadonlyArray<{ id: string; name: string }>;
  }>;
  examBoards: ReadonlyArray<ExamBoard>;
  /** ?topic=&board= from the coverage gaps, when valid; format follows the board (§ 5.4). */
  defaults: {
    topicId: string | null;
    examBoardId: string | null;
    format: QuestionFormat | null;
    quantity: number;
  };
};

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** /questions/generate (CA-23). */
export async function getGenerationOptions(
  client: DbClient,
  userId: string,
  searchParams: Record<string, string | string[] | undefined>,
): Promise<LoadResult<GenerationOptions>> {
  const [aiMode, inputs, boards] = await Promise.all([
    readAIMode(client, userId),
    getPriorityInputs(client, userId),
    readExamBoards(client),
  ]);
  if (!aiMode.ok) return aiMode;
  if (!inputs.ok) return inputs;
  if (!boards.ok) return boards;

  const topics = rankTechnicalTopics(inputs.value.topics, inputs.value).map((topic) => ({
    id: topic.id,
    name: topic.name,
    subtopics: topic.subtopics.map(({ id, name }) => ({ id, name })),
  }));
  const topicId = single(searchParams.topic);
  const board = boards.value.find((candidate) => candidate.id === single(searchParams.board));
  return {
    ok: true,
    value: {
      aiMode: aiMode.value,
      topics,
      examBoards: boards.value,
      defaults: {
        topicId: topics.some((topic) => topic.id === topicId) ? (topicId ?? null) : null,
        examBoardId: board?.id ?? null,
        format: board?.defaultFormat ?? null,
        quantity: DEFAULT_GENERATED_QUANTITY,
      },
    },
  };
}
