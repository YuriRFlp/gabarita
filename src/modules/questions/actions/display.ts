import type { ReferenceCatalog } from '../data/reference-catalog';
import type { StoredPaper, StoredQuestion } from '../data/questions-repository';

const DAY = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** "30/11/2026", the calendar day in Brasília. */
export function formatDay(instant: Date): string {
  return DAY.format(instant);
}

/** "30/11/2026" from a YYYY-MM-DD calendar day (no time zone shift). */
export function formatCalendarDay(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

export function boardName(names: ReadonlyMap<string, string>, examBoardId: string): string {
  return names.get(examBoardId) ?? examBoardId;
}

/** "FCC · TRT-99 · 2024". */
export function paperLabel(
  names: ReadonlyMap<string, string>,
  paper: Pick<StoredPaper, 'examBoardId' | 'agency' | 'year'>,
): string {
  return `${boardName(names, paper.examBoardId)} · ${paper.agency} · ${paper.year}`;
}

/** CA-36: "FCC · TRT-99 · 2024 · questão 43" or "Questão inédita gerada por IA, revisada". */
export function originLabel(
  names: ReadonlyMap<string, string>,
  question: Pick<StoredQuestion, 'paper' | 'number' | 'source' | 'reviewedAt'>,
): string {
  if (question.paper) {
    const label = paperLabel(names, question.paper);
    return question.number === null ? label : `${label} · questão ${question.number}`;
  }
  if (question.source === 'ai_manual' || question.source === 'ai_api') {
    return question.reviewedAt === null
      ? 'Questão inédita gerada por IA, não revisada'
      : 'Questão inédita gerada por IA, revisada';
  }
  return 'Questão sem prova';
}

export type TopicRef = { topicId: string; topicName: string; subtopicName: string | null };

export function topicRefs(
  catalog: Pick<ReferenceCatalog, 'topicNames' | 'topics'>,
  topics: ReadonlyArray<{
    topicId: string;
    subtopicId: string | null;
    subtopicName?: string | null;
  }>,
): TopicRef[] {
  return topics.map((topic) => ({
    topicId: topic.topicId,
    topicName: catalog.topicNames.get(topic.topicId) ?? topic.topicId,
    subtopicName:
      topic.subtopicName ??
      catalog.topics
        .find((candidate) => candidate.id === topic.topicId)
        ?.subtopics.find((subtopic) => subtopic.id === topic.subtopicId)?.name ??
      null,
  }));
}
