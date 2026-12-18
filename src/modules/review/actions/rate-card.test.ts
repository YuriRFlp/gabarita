import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyReviewEvents, readCard, readFsrsSettings } from '../data/review-repository';
import type { StoredCard } from '../domain';
import { rateCard } from './rate-card';
import { INITIAL_RATING_STATE } from './rating-state';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('./session', () => ({ requireUser: async () => ({ client: {}, userId: 'user' }) }));
vi.mock('../data/review-repository', () => ({
  applyReviewEvents: vi.fn(),
  readCard: vi.fn(),
  readFsrsSettings: vi.fn(),
}));

const CARD_ID = '3f1a0c52-6c1e-4a53-9d8e-0d8f6a2b1c11';

const CARD: StoredCard = {
  id: CARD_ID,
  type: 'concept',
  questionId: null,
  subtopicId: null,
  suspended: false,
  createdAt: new Date('2026-12-01T12:00:00Z'),
  fsrs: {
    due: new Date('2026-12-15T12:00:00Z'),
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    state: 0,
    lastReview: null,
  },
  question: null,
};

const SAVE_FAILED = {
  status: 'error',
  message: 'Não foi possível registrar a nota. Tente de novo.',
  cardId: CARD_ID,
};

function form(): FormData {
  const data = new FormData();
  data.set('cardId', CARD_ID);
  data.set('eventId', '7b2e4d93-1a2f-4c64-8e9f-1e9a7b3c2d22');
  data.set('rating', '3');
  data.set('expectedLastReview', '');
  return data;
}

const rate = () => rateCard(INITIAL_RATING_STATE, form());

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readCard).mockResolvedValue({ ok: true, value: CARD });
  vi.mocked(readFsrsSettings).mockResolvedValue({
    ok: true,
    value: { desiredRetention: 0.9, newCardsPerDay: 20, examDate: null },
  });
});

describe('rateCard — failures of reading or writing', () => {
  it('writes nothing when the card cannot be read', async () => {
    vi.mocked(readCard).mockResolvedValue({ ok: false, error: 'load_failed' });

    expect(await rate()).toEqual(SAVE_FAILED);
    expect(applyReviewEvents).not.toHaveBeenCalled();
  });

  it('writes nothing when the settings cannot be read', async () => {
    vi.mocked(readFsrsSettings).mockResolvedValue({ ok: false, error: 'load_failed' });

    expect(await rate()).toEqual(SAVE_FAILED);
    expect(applyReviewEvents).not.toHaveBeenCalled();
  });

  it('reports the failure of the write', async () => {
    vi.mocked(applyReviewEvents).mockResolvedValue({ ok: false, error: 'write_failed' });

    expect(await rate()).toEqual(SAVE_FAILED);
  });
});
