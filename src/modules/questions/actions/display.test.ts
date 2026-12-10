import { describe, expect, it } from 'vitest';
import {
  boardName,
  formatCalendarDay,
  formatDay,
  originLabel,
  paperLabel,
  topicRefs,
} from './display';

const names = new Map([['fcc', 'Fundação Carlos Chagas']]);
const paper = { examBoardId: 'fcc', agency: 'TRT-99', year: 2024 };

describe('dates', () => {
  it('shows the day in Brasília, not in UTC', () => {
    expect(formatDay(new Date('2026-12-01T02:30:00Z'))).toBe('30/11/2026');
  });

  it('reformats a calendar day without shifting it', () => {
    expect(formatCalendarDay('2026-01-05')).toBe('05/01/2026');
  });
});

describe('labels', () => {
  it('falls back to the id of an unknown board', () => {
    expect(boardName(names, 'fcc')).toBe('Fundação Carlos Chagas');
    expect(boardName(names, 'xyz')).toBe('xyz');
  });

  it('labels a paper as board · agency · year', () => {
    expect(paperLabel(names, paper)).toBe('Fundação Carlos Chagas · TRT-99 · 2024');
  });

  it('labels the origin of a question of a paper with its number', () => {
    expect(
      originLabel(names, {
        paper: { ...paper } as never,
        number: 43,
        source: 'past_paper',
        reviewedAt: null,
      }),
    ).toBe('Fundação Carlos Chagas · TRT-99 · 2024 · questão 43');
  });

  it('labels the origin of a generated question as reviewed or not', () => {
    expect(
      originLabel(names, {
        paper: null,
        number: null,
        source: 'ai_manual',
        reviewedAt: new Date(),
      }),
    ).toBe('Questão inédita gerada por IA, revisada');
    expect(
      originLabel(names, { paper: null, number: null, source: 'ai_manual', reviewedAt: null }),
    ).toBe('Questão inédita gerada por IA, não revisada');
  });
});

describe('topicRefs', () => {
  const catalog = {
    topicNames: new Map([['redes', 'Redes de computadores']]),
    topics: [
      {
        id: 'redes',
        category: 'specific' as const,
        subtopics: [{ id: 'sub-tcp', name: 'TCP/IP' }],
      },
    ],
  };

  it('names the topic and resolves the subtopic from the catalog when the row has no name', () => {
    expect(topicRefs(catalog, [{ topicId: 'redes', subtopicId: 'sub-tcp' }])).toEqual([
      { topicId: 'redes', topicName: 'Redes de computadores', subtopicName: 'TCP/IP' },
    ]);
  });

  it('keeps the id as the name of an unknown topic and no subtopic when there is none', () => {
    expect(topicRefs(catalog, [{ topicId: 'x', subtopicId: null }])).toEqual([
      { topicId: 'x', topicName: 'x', subtopicName: null },
    ]);
  });
});
