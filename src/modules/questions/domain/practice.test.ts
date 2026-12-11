import { describe, expect, it } from 'vitest';
import {
  filterPracticeCandidates,
  isPracticeEligible,
  pickNextQuestion,
  questionYear,
  resolveDefaultPracticeFilter,
  type PracticeCandidate,
  type PracticeFilter,
  type PracticeTopic,
} from './practice';

const NOW = new Date('2026-11-20T18:00:00Z');

function candidate(overrides: Partial<PracticeCandidate> = {}): PracticeCandidate {
  return {
    questionId: 'q-1',
    examBoardId: 'fcc',
    source: 'past_paper',
    annulled: false,
    reviewedAt: null,
    outdatedAt: null,
    createdAt: new Date('2026-01-10T12:00:00Z'),
    paper: { year: 2024, agencyKind: 'court', answerKeyStatus: 'final' },
    topicIds: ['banco_dados'],
    lastAnsweredAt: null,
    ...overrides,
  };
}

const TOPIC: PracticeTopic = {
  id: 'banco_dados',
  category: 'specific',
  courtOnly: false,
  recencyWindowYears: null,
};
const FILTER: PracticeFilter = {
  topicId: 'banco_dados',
  examBoardIds: ['fcc'],
  layer: 'courts',
  sinceYear: null,
};

function ids(
  candidates: ReadonlyArray<PracticeCandidate>,
  filter: Partial<PracticeFilter> = {},
  topic: Partial<PracticeTopic> = {},
): string[] {
  return filterPracticeCandidates(
    candidates,
    { ...FILTER, ...filter },
    { ...TOPIC, ...topic },
    NOW,
  ).candidates.map((c) => c.questionId);
}

describe('isPracticeEligible — CA-28', () => {
  it('excludes an annulled question', () => {
    expect(isPracticeEligible(candidate({ annulled: true }))).toBe(false);
  });

  it('excludes an AI question without review and includes it once reviewed', () => {
    expect(isPracticeEligible(candidate({ source: 'ai_manual', paper: null }))).toBe(false);
    expect(isPracticeEligible(candidate({ source: 'ai_api', paper: null }))).toBe(false);
    expect(
      isPracticeEligible(candidate({ source: 'ai_manual', paper: null, reviewedAt: NOW })),
    ).toBe(true);
  });

  it.each(['past_paper', 'official', 'user'] as const)('includes %s without review', (source) => {
    expect(isPracticeEligible(candidate({ source }))).toBe(true);
  });
});

describe('filterPracticeCandidates — CA-28: board and topic', () => {
  it('keeps only the boards of the filter and the questions of the topic', () => {
    const candidates = [
      candidate({ questionId: 'fcc-db' }),
      candidate({ questionId: 'cebraspe-db', examBoardId: 'cebraspe' }),
      candidate({ questionId: 'fcc-redes', topicIds: ['redes'] }),
      candidate({ questionId: 'fcc-both', topicIds: ['redes', 'banco_dados'] }),
    ];
    expect(ids(candidates)).toEqual(['fcc-db', 'fcc-both']);
  });
});

describe('filterPracticeCandidates — CA-26: unreviewed generated question', () => {
  it('stays out of practice', () => {
    expect(ids([candidate({ source: 'ai_manual', paper: null })])).toEqual([]);
  });
});

describe('filterPracticeCandidates — CA-63: outdated question', () => {
  const outdated = candidate({ questionId: 'old', outdatedAt: new Date('2026-11-01T12:00:00Z') });

  it('stays out in any layer, board and year', () => {
    expect(ids([outdated])).toEqual([]);
    expect(ids([outdated], { layer: 'all_agencies', examBoardIds: ['fcc', 'cebraspe'] })).toEqual(
      [],
    );
    expect(ids([outdated], { sinceYear: 2000 })).toEqual([]);
  });

  it('comes back once unmarked', () => {
    expect(ids([{ ...outdated, outdatedAt: null }])).toEqual(['old']);
  });

  it('keeps a question of a paper with a preliminary answer key', () => {
    const preliminary = candidate({
      questionId: 'prelim',
      paper: { year: 2022, agencyKind: 'court', answerKeyStatus: 'preliminary' },
    });
    expect(ids([preliminary])).toEqual(['prelim']);
  });
});

describe('filterPracticeCandidates — CA-29: layers', () => {
  const candidates = [
    candidate({ questionId: 'court' }),
    candidate({ questionId: 'generated', source: 'ai_manual', paper: null, reviewedAt: NOW }),
    candidate({
      questionId: 'other',
      paper: { year: 2024, agencyKind: 'other', answerKeyStatus: 'final' },
    }),
  ];

  it('layer 1 keeps courts and generated questions only', () => {
    const result = filterPracticeCandidates(candidates, FILTER, TOPIC, NOW);
    expect(result.candidates.map((c) => c.questionId)).toEqual(['court', 'generated']);
    expect(result.otherAgenciesApplied).toBe(false);
  });

  it('layer 2 adds other agencies on a technical topic', () => {
    const result = filterPracticeCandidates(
      candidates,
      { ...FILTER, layer: 'all_agencies' },
      TOPIC,
      NOW,
    );
    expect(result.candidates.map((c) => c.questionId)).toEqual(['court', 'generated', 'other']);
    expect(result.otherAgenciesApplied).toBe(true);
  });

  it('layer 2 on a court_only topic returns the layer 1 set', () => {
    const result = filterPracticeCandidates(
      candidates,
      { ...FILTER, layer: 'all_agencies' },
      { ...TOPIC, courtOnly: true },
      NOW,
    );
    expect(result.candidates.map((c) => c.questionId)).toEqual(['court', 'generated']);
    expect(result.otherAgenciesApplied).toBe(false);
  });

  it('never returns questions for a general topic, nor for a topic other than the filter', () => {
    const general = { ...TOPIC, category: 'general' as const };
    expect(ids(candidates, { layer: 'all_agencies' }, general)).toEqual([]);
    expect(ids(candidates, {}, { id: 'redes' })).toEqual([]);
  });
});

describe('questionYear and recency — CA-30', () => {
  it('uses the paper year', () => {
    expect(
      questionYear(
        candidate({ paper: { year: 2019, agencyKind: 'court', answerKeyStatus: 'final' } }),
      ),
    ).toBe(2019);
  });

  it('uses created_at in America/Sao_Paulo without a paper (23h30 on 31/12/2025 is 2025)', () => {
    const lateNewYearsEve = new Date('2026-01-01T02:30:00Z');
    expect(questionYear({ paper: null, createdAt: lateNewYearsEve })).toBe(2025);
  });

  const byYear = (year: number) =>
    candidate({
      questionId: `y${year}`,
      paper: { year, agencyKind: 'court', answerKeyStatus: 'final' },
    });
  const years = [byYear(2020), byYear(2021), byYear(2022)];

  it('applies sinceYear with the exact limit', () => {
    expect(ids(years, { sinceYear: 2021 })).toEqual(['y2021', 'y2022']);
  });

  it('applies the topic window when the filter has no year (2026, window 5 → since 2022)', () => {
    const result = filterPracticeCandidates(
      years,
      FILTER,
      { ...TOPIC, recencyWindowYears: 5 },
      NOW,
    );
    expect(result.candidates.map((c) => c.questionId)).toEqual(['y2022']);
    expect(result.effectiveSinceYear).toBe(2022);
  });

  it('has no cut without window and without year', () => {
    const result = filterPracticeCandidates(years, FILTER, TOPIC, NOW);
    expect(result.candidates).toHaveLength(3);
    expect(result.effectiveSinceYear).toBeNull();
  });

  it('lets the filter year override the topic window', () => {
    expect(ids(years, { sinceYear: 2020 }, { recencyWindowYears: 5 })).toEqual([
      'y2020',
      'y2021',
      'y2022',
    ]);
  });
});

describe('pickNextQuestion — CA-31 (rule m)', () => {
  const weights = new Map([
    ['fcc', 0.6],
    ['cebraspe', 0.2],
  ]);
  const fcc = candidate({ questionId: 'fcc-1' });
  const cebraspe = candidate({ questionId: 'ceb-1', examBoardId: 'cebraspe' });

  function sequence(...values: number[]): () => number {
    let index = 0;
    return () => values[index++] ?? 0;
  }

  it('draws the board by weight: 0.7 → FCC, 0.8 → Cebraspe', () => {
    expect(pickNextQuestion([fcc, cebraspe], weights, sequence(0.7, 0))?.questionId).toBe('fcc-1');
    expect(pickNextQuestion([fcc, cebraspe], weights, sequence(0.8, 0))?.questionId).toBe('ceb-1');
  });

  it('calls random twice: board, then question uniform among the board questions sorted by id', () => {
    const calls: number[] = [];
    const random = () => {
      calls.push(calls.length);
      return calls.length === 1 ? 0.1 : 0.6;
    };
    const fccB = candidate({ questionId: 'fcc-b' });
    const fccA = candidate({ questionId: 'fcc-a' });
    expect(pickNextQuestion([fccB, fccA, cebraspe], weights, random)?.questionId).toBe('fcc-b');
    expect(calls).toHaveLength(2);
  });

  it('prefers questions never answered', () => {
    const answered = candidate({
      questionId: 'fcc-0',
      lastAnsweredAt: new Date('2026-11-01T00:00:00Z'),
    });
    expect(pickNextQuestion([answered, cebraspe], weights, sequence(0, 0))?.questionId).toBe(
      'ceb-1',
    );
  });

  it('then takes the oldest answered group', () => {
    const old = candidate({ questionId: 'old', lastAnsweredAt: new Date('2026-10-01T00:00:00Z') });
    const recent = candidate({
      questionId: 'recent',
      lastAnsweredAt: new Date('2026-11-01T00:00:00Z'),
    });
    expect(pickNextQuestion([recent, old], weights, sequence(0.99, 0.99))?.questionId).toBe('old');
  });

  it('draws uniformly when every board of the group weighs 0 or is missing', () => {
    const vunesp = candidate({ questionId: 'vun-1', examBoardId: 'vunesp' });
    const zero = new Map([['fcc', 0]]);
    expect(pickNextQuestion([fcc, vunesp], zero, sequence(0.2, 0))?.questionId).toBe('fcc-1');
    expect(pickNextQuestion([fcc, vunesp], zero, sequence(0.7, 0))?.questionId).toBe('vun-1');
  });

  it('never draws a board of weight 0 when another has weight', () => {
    const vunesp = candidate({ questionId: 'vun-1', examBoardId: 'vunesp' });
    expect(pickNextQuestion([fcc, vunesp], weights, sequence(0.9999999, 0))?.questionId).toBe(
      'fcc-1',
    );
  });

  it('breaks weight ties by board id', () => {
    const tied = new Map([
      ['fcc', 0.3],
      ['cebraspe', 0.3],
    ]);
    expect(pickNextQuestion([fcc, cebraspe], tied, sequence(0.1, 0))?.questionId).toBe('ceb-1');
  });

  it('brings back the only eligible question and returns null when there is none', () => {
    const answered = { ...fcc, lastAnsweredAt: NOW };
    expect(pickNextQuestion([answered], weights, () => 0.5)?.questionId).toBe('fcc-1');
    expect(pickNextQuestion([], weights, () => 0.5)).toBeNull();
  });

  it('always returns the same question with a fixed random', () => {
    const pool = [fcc, cebraspe, candidate({ questionId: 'fcc-2' })];
    const first = pickNextQuestion(pool, weights, () => 0.42);
    expect(pickNextQuestion(pool, weights, () => 0.42)).toBe(first);
  });
});

describe('resolveDefaultPracticeFilter — CA-32 (rule d)', () => {
  const boardPriorities = new Map([
    ['fcc', 0.27],
    ['cebraspe', 0.18],
    ['vunesp', 0],
  ]);

  it('uses only the target exam board when its notice is published', () => {
    const filter = resolveDefaultPracticeFilter({
      topic: TOPIC,
      target: { examId: 'trt99', examBoardId: 'vunesp', noticePublished: true },
      boardPriorities,
    });
    expect(filter).toEqual({
      topicId: 'banco_dados',
      examBoardIds: ['vunesp'],
      layer: 'courts',
      sinceYear: null,
    });
  });

  it('uses every board, by priority, when the notice is not published', () => {
    const filter = resolveDefaultPracticeFilter({
      topic: TOPIC,
      target: { examId: 'trt99', examBoardId: 'vunesp', noticePublished: false },
      boardPriorities,
    });
    expect(filter.examBoardIds).toEqual(['fcc', 'cebraspe', 'vunesp']);
  });

  it('uses every board when none has priority, without a target exam', () => {
    const none = new Map([
      ['fcc', 0],
      ['cebraspe', 0],
    ]);
    const filter = resolveDefaultPracticeFilter({
      topic: TOPIC,
      target: null,
      boardPriorities: none,
    });
    expect(filter.examBoardIds).toEqual(['cebraspe', 'fcc']);
    expect(filter.layer).toBe('courts');
    expect(filter.sinceYear).toBeNull();
  });
});
