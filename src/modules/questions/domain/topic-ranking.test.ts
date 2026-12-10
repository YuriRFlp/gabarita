import type { BoardExam, TopicPriorityInputs } from '@/modules/topics/domain';
import { describe, expect, it } from 'vitest';
import { rankTechnicalTopics } from './topic-ranking';

const EXAM: BoardExam = {
  id: 'trt98',
  court: 'TRT-98',
  year: 2024,
  examBoardId: 'fcc',
  examBoardName: 'FCC',
  targetWeight: 1,
  active: true,
};

const INPUTS: TopicPriorityInputs = {
  exams: [EXAM],
  incidences: [
    { examId: 'trt98', topicId: 'redes', value: 0.5 },
    { examId: 'trt98', topicId: 'banco_dados', value: 1 },
    { examId: 'trt98', topicId: 'portugues', value: 1 },
  ],
};

describe('rankTechnicalTopics', () => {
  it('keeps only technical topics, by topic priority descending and input order on ties', () => {
    const topics = [
      { id: 'portugues', category: 'general' as const },
      { id: 'lgpd', category: 'specific' as const },
      { id: 'redes', category: 'specific' as const },
      { id: 'ia_ml', category: 'specific' as const },
      { id: 'banco_dados', category: 'specific' as const },
    ];

    expect(rankTechnicalTopics(topics, INPUTS).map((topic) => topic.id)).toEqual([
      'banco_dados',
      'redes',
      'lgpd',
      'ia_ml',
    ]);
  });
});
