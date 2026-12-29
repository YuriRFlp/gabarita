import { loadCatalog } from '../../scripts/catalog/load-catalog.ts';
import type { TopicMapSource } from '../../src/modules/topics/domain/index.ts';
import priorities from './seed-priorities.json';

/** The priorities published with the taxonomy v0.3, the reference for CA-1. */
export function seedPriorities(): Array<{ topicId: string; priority: number }> {
  return Object.entries(priorities).map(([topicId, priority]) => ({ topicId, priority }));
}

/** Topic map source as the seed loads it: every legacy exam active, no answers, default weights. */
export function seedTopicMapSource(): TopicMapSource {
  const catalog = loadCatalog();
  const boardNames = new Map(catalog.examBoards.map((board) => [board.id, board.name]));
  const legacyExams = catalog.exams.flatMap(({ exam }) => {
    const legacy = catalog.legacyExams[exam.id];
    if (!legacy || exam.year === null || exam.exam_board === null) return [];
    const position = exam.positions.find((candidate) => candidate.id === legacy.exam_position);
    return [{ exam, legacy, year: exam.year, board: exam.exam_board, position }];
  });
  return {
    topics: catalog.topics.map((topic, index) => ({
      id: topic.id,
      name: topic.name,
      category: topic.category,
      profile: topic.profile,
      phase: topic.phase,
      sortOrder: index + 1,
      subtopics: topic.subtopics.map((subtopic, position) => ({
        id: `${topic.id}_${position + 1}`,
        name: subtopic.name,
        sortOrder: position + 1,
      })),
    })),
    exams: legacyExams.map(({ exam, legacy, year, board }) => ({
      id: exam.id,
      court: legacy.court_label,
      year,
      examBoardName: boardNames.get(board) ?? board,
      targetWeight: legacy.target_weight,
      active: true,
    })),
    incidences: legacyExams.flatMap(({ exam, position }) =>
      Object.entries(position?.incidence ?? {}).map(([topicId, value]) => ({
        examId: exam.id,
        topicId,
        value,
      })),
    ),
    performance: [],
    weightOverrides: [],
    averageRetention: new Map(),
  };
}
