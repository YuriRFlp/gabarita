import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CARD_ID, QUESTION_REVEALED, makeCurrent, makeReview } from '#factories/review-views';
import { asServerAction, serverFormActions } from '#factories/server-action';
import type { Review } from '../actions/get-review';
import type { RatingState } from '../actions/rating-state';
import type { RateAction } from './ReviewRatingForm';
import { ReviewView } from './ReviewView';

const idle = async (previous: RatingState) => previous;

function view(review: Review, action: RateAction = idle) {
  return <ReviewView result={{ ok: true, value: review }} rateAction={action} />;
}

const revealed = (changes: Partial<Review> = {}) =>
  makeReview({ current: makeCurrent({ revealed: QUESTION_REVEALED }), ...changes });

function emptyQueue(changes: Partial<Review['queue']> = {}): Review {
  return makeReview({
    current: null,
    queue: {
      items: [],
      counts: { learning: 0, review: 0, new: 0 },
      newWaiting: 0,
      next: null,
      hasCards: true,
      ...changes,
    },
  });
}

describe('ReviewView — front of the card (CA-29, CA-30)', () => {
  it('shows one h1, the queue counts and the question without the answer', () => {
    render(view(makeReview()));

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Revisão' })).toBeInTheDocument();
    expect(screen.getByText('Aprendendo 0 · Para revisar 1 · Novos 0')).toBeInTheDocument();
    expect(screen.getByText(/FCC · TRT-99 · 2024 · questão 43/)).toBeInTheDocument();
    expect(screen.getByText('Texto-base fictício.')).toBeInTheDocument();
    expect(screen.getByText('Enunciado fictício sobre redes.')).toBeInTheDocument();
    expect(screen.getByText('Alternativa fictícia D')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByText(/Gabarito/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Errei|Bom/ })).not.toBeInTheDocument();
  });

  it('reveals through a link, so it works without JavaScript', () => {
    render(view(makeReview()));

    expect(screen.getByRole('link', { name: 'Mostrar resposta' })).toHaveAttribute(
      'href',
      `/review?card=${CARD_ID}&reveal=1`,
    );
  });

  it('takes a button in place of the link for the offline shell (SPEC-021 CA-15)', () => {
    render(
      <ReviewView
        result={{ ok: true, value: makeReview() }}
        rateAction={idle}
        revealControl={(id) => <button type="button">Mostrar {id}</button>}
      />,
    );

    expect(screen.getByRole('button', { name: `Mostrar ${CARD_ID}` })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Mostrar resposta' })).not.toBeInTheDocument();
  });

  it.each([
    ['Novo', { kind: 'new' as const }],
    ['Atrasado', { overdue: true }],
  ])('tags the card as "%s" in text', (tag, changes) => {
    render(view(makeReview({ current: makeCurrent(changes) })));

    expect(screen.getByText(tag)).toHaveClass('gb-tag');
  });

  it('does not tag a review card due today', () => {
    render(view(makeReview()));

    expect(screen.queryByText(/^(Novo|Atrasado)$/)).not.toBeInTheDocument();
  });

  it('tells how many new cards wait for the next days', () => {
    const review = makeReview();
    render(view({ ...review, queue: { ...review.queue, newWaiting: 15 } }));

    expect(screen.getByText('15 novos aguardam os próximos dias')).toBeInTheDocument();
  });
});

describe('ReviewView — back of the card (CA-29)', () => {
  it('marks the key with icon and text and shows commentary and last answer', () => {
    render(view(revealed()));

    const key = screen.getByText('Gabarito');
    expect(key.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('Gabarito: B')).toBeInTheDocument();
    expect(
      screen.getByText('Sua última resposta: D, errada, com dúvida, em 12/12/2026'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Comentário/ })).toHaveTextContent(
      'Comentário gerado por IA',
    );
    expect(screen.queryByRole('link', { name: 'Mostrar resposta' })).not.toBeInTheDocument();
  });

  it('moves the focus to the start of the back', () => {
    render(view(revealed()));

    expect(screen.getByRole('heading', { level: 2, name: 'Resposta' })).toHaveFocus();
  });

  it('offers the four ratings, each with its next interval, "Errei" with an icon', () => {
    render(view(revealed()));

    const group = screen.getByRole('group', { name: 'Sua nota' });
    const names = ['Errei · 1 min', 'Difícil · 6 min', 'Bom · 3 dias', 'Fácil · 8 dias'];
    for (const name of names) {
      expect(within(group).getByRole('button', { name })).toBeEnabled();
    }
    expect(
      within(group).getByRole('button', { name: names[0] }).querySelector('svg'),
    ).not.toBeNull();
  });

  it('speaks Certo and Errado for a true/false card', () => {
    const current = makeCurrent({
      front: {
        type: 'question',
        question: {
          id: 'q-2',
          format: 'true_false',
          baseText: null,
          statement: 'Item fictício.',
          options: null,
        },
        origin: { paper: null, number: null, source: 'user', reviewedAt: null },
      },
      revealed: {
        ...QUESTION_REVEALED,
        back: {
          type: 'question',
          answerKey: 'C',
          commentaryMd: null,
          commentaryByAI: false,
          lastAnswer: {
            answer: null,
            correct: null,
            confidence: null,
            answeredAt: new Date('2026-12-12T15:00:00Z'),
          },
        },
      },
    });
    render(view(makeReview({ current })));

    expect(screen.getByText('Gabarito: Certo')).toBeInTheDocument();
    expect(screen.getByText('Sua última resposta: em branco, em 12/12/2026')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Comentário/ })).not.toBeInTheDocument();
  });

  it('shows front and back of a concept card as plain text', () => {
    const current = makeCurrent({
      front: { type: 'concept', front: 'Frente fictícia **literal**' },
      revealed: { ...QUESTION_REVEALED, back: { type: 'concept', text: 'Verso fictício' } },
    });
    render(view(makeReview({ current })));

    expect(screen.getByText('Frente fictícia **literal**')).toBeInTheDocument();
    expect(screen.getByText('Verso fictício')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bom · 3 dias' })).toBeInTheDocument();
  });
});

describe('ReviewView — rating', () => {
  it('posts the card, the event, the state shown and the rating', async () => {
    const user = userEvent.setup();
    const action = vi.fn(async (previous: RatingState, data: FormData) => {
      void data;
      return previous;
    });
    render(view(revealed(), action));

    await user.click(screen.getByRole('button', { name: 'Bom · 3 dias' }));

    expect(Object.fromEntries(action.mock.calls[0]![1])).toEqual({
      cardId: CARD_ID,
      eventId: QUESTION_REVEALED.rating.eventId,
      expectedLastReview: '',
      rating: '3',
    });
  });

  it('keeps the error over the next card and drops it on another card back', async () => {
    const user = userEvent.setup();
    const message = 'Este cartão já foi avaliado em outra aba ou aparelho.';
    const action = async (): Promise<RatingState> => ({
      status: 'error',
      message,
      cardId: CARD_ID,
    });
    const { rerender } = render(view(revealed(), action));

    await user.click(screen.getByRole('button', { name: 'Bom · 3 dias' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(message);
    await waitFor(() => expect(alert).toHaveFocus());

    const nextId = '9c3f5ea4-2b30-4d75-9fa0-2fab8c4d3e33';
    rerender(view(makeReview({ current: makeCurrent({ cardId: nextId }) }), action));
    expect(screen.getByRole('alert')).toHaveTextContent(message);

    const nextBack = {
      ...QUESTION_REVEALED,
      rating: { ...QUESTION_REVEALED.rating, cardId: nextId },
    };
    rerender(
      view(makeReview({ current: makeCurrent({ cardId: nextId, revealed: nextBack }) }), action),
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('posts without JavaScript', () => {
    const actions = serverFormActions(view(revealed(), asServerAction(vi.fn(idle))));

    expect(actions).toHaveLength(4);
    for (const action of actions) expect(action).not.toContain('javascript:');
  });

  it('announces the rating and focuses the next card', () => {
    render(view(makeReview({ rated: true })));

    expect(screen.getByRole('status')).toHaveTextContent('Nota registrada');
    expect(screen.getByRole('heading', { level: 2, name: 'Pergunta' })).toHaveFocus();
  });

  it('announces nothing and keeps the focus on a plain visit', () => {
    render(view(makeReview()));

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });
});

describe('ReviewView — states (CA-31)', () => {
  it('a) invites a user without cards to the practice', () => {
    render(view(emptyQueue({ hasCards: false })));

    expect(screen.getByText('Você ainda não tem cartões.')).toBeInTheDocument();
    expect(
      screen.getByText('Eles nascem dos erros, chutes e dúvidas da prática.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para a prática' })).toHaveAttribute(
      'href',
      '/questions/practice',
    );
    expect(screen.queryByText(/Para revisar/)).not.toBeInTheDocument();
  });

  it('b) says the review of the day is done, with the next due day and the new ones waiting', () => {
    render(view(emptyQueue({ next: { kind: 'day', date: '2026-12-18' }, newWaiting: 1 })));

    expect(screen.getByText('Revisão de hoje concluída.')).toBeInTheDocument();
    expect(screen.getByText('Próxima revisão: 18/12/2026.')).toBeInTheDocument();
    expect(screen.getAllByText('1 novo aguarda os próximos dias')).toHaveLength(1);
  });

  it.each([
    [1, '1 cartão volta às 09h21'],
    [2, '2 cartões voltam a partir das 09h21'],
  ])('c) says when %i learning cards come back, with "Atualizar"', (count, title) => {
    const next = { kind: 'learning' as const, at: new Date('2026-12-15T12:21:00Z'), count };
    render(view(emptyQueue({ next })));

    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Atualizar' })).toHaveAttribute('href', '/review');
  });

  it('d) shows the read error with "Tentar de novo"', () => {
    render(<ReviewView result={{ ok: false }} rateAction={idle} />);

    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar a revisão.');
    expect(screen.getByRole('link', { name: 'Tentar de novo' })).toHaveAttribute('href', '/review');
    expect(screen.getByRole('heading', { level: 1, name: 'Revisão' })).toBeInTheDocument();
  });
});
