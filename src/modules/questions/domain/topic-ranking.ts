import { computeTopicPriority, type TopicPriorityInputs } from '@/modules/topics/domain';
import type { PracticeTopic } from './practice';

/** Technical topics by topic priority descending, input order on ties (as the coverage rows). */
export function rankTechnicalTopics<T extends Pick<PracticeTopic, 'id' | 'category'>>(
  topics: ReadonlyArray<T>,
  inputs: TopicPriorityInputs,
): T[] {
  return topics
    .filter((topic) => topic.category === 'specific')
    .map((topic) => ({
      topic,
      priority: computeTopicPriority(topic.id, inputs.exams, inputs.incidences).priority,
    }))
    .sort((a, b) => b.priority - a.priority)
    .map(({ topic }) => topic);
}
