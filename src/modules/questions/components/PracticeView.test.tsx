import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { formError, type FormState } from '../actions/form-state';
import type { Practice, PracticeFeedback, PracticeQuestion } from '../actions/get-practice';
import { PracticeView } from './PracticeView';

type Running = Extract<Practice, { kind: 'practice' }>;

const QUESTION: PracticeQuestion = {
  id: 'q-1',
  format: 'multiple_choice',
  baseText: null,
  statement: 'Enunciado fictício com __NÃO__ sublinhado.',
  options: [
    { letter: 'A', text: 'Alternativa fictícia A' },
    { letter: 'B', text: 'Alternativa fictícia B' },
  ],
  originLabel: 'FCC · TRT-99 · 2024 · questão 41',
};

const TRUE_FALSE: PracticeQuestion = { ...QUESTION, format: 'true_false', options: null };

const FEEDBACK: PracticeFeedback = {
  ...QUESTION,
  answerId: 'a-1',
  result: 'wrong',
  answer: 'A',
  confidence: 'certain',
  answerKey: 'B',
  commentaryMd: 'Comentário **fictício** <img src=x onerror=alert(1)>',
  commentaryByAI: true,
  preliminaryKey: true,
  annulled: false,
  outdated: false,
  cardStatus: null,
};

function running(changes: Partial<Running> = {}): Running {
  return {
    kind: 'practice',
    warnings: [],
    topic: { id: 'redes', name: 'Redes', courtOnly: false, recencyWindowYears: null },
    topics: [{ id: 'redes', name: 'Redes', eligibleCount: 2 }],
    filter: { topicId: 'redes', examBoardIds: ['fcc'], layer: 'courts', sinceYear: null },
    urlFilter: { topicId: 'redes' },
    examBoards: [
      {
        id: 'fcc',
        name: 'FCC',
        defaultFormat: 'multiple_choice',
        selected: true,
        boardPriority: 1,
      },
      {
        id: 'fgv',
        name: 'FGV',
        defaultFormat: 'multiple_choice',
        selected: false,
        boardPriority: 0,
      },
    ],
    otherAgenciesApplied: false,
    courtOnlyNotice: false,
    effectiveSinceYear: null,
    counts: { inFilter: 2, neverAnswered: 1 },
    question: QUESTION,
    shownAt: '2026-12-11T12:00:00.000Z',
    feedback: null,
    nextHref: '/questions/practice?topic=redes',
    emptyState: {
      widenToOtherAgenciesHref: null,
      allBoardsHref: null,
      removeYearCutHref: null,
      externalResultHref: '/questions/external?topic=redes',
    },
    ...changes,
  };
}

const idle = async (previous: FormState) => previous;

function renderView(practice: Practice, action = idle) {
  return render(
    <PracticeView
      result={{ ok: true, value: practice }}
      answerAction={action}
      retryHref="/questions/practice"
    />,
  );
}

describe('PracticeView', () => {
  it('shows the question with its options, confidence and no key', () => {
    renderView(running());

    expect(screen.getByRole('heading', { level: 1, name: 'Redes' })).toBeInTheDocument();
    expect(screen.getByText('2 questões no filtro · 1 nunca respondida')).toBeInTheDocument();
    expect(screen.getByText('NÃO').tagName).toBe('U');
    expect(screen.getByRole('radio', { name: /Alternativa B:/ })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Confiança' })).toBeInTheDocument();
    expect(screen.queryByText(/Gabarito/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deixar em branco' })).not.toBeInTheDocument();
  });

  it('offers "Deixar em branco" only for Certo/Errado — CA-34', () => {
    renderView(running({ question: TRUE_FALSE }));

    expect(screen.getByRole('radio', { name: 'Certo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deixar em branco' })).toBeInTheDocument();
  });

  it('keeps what was chosen and focuses the error — CA-51', async () => {
    const user = userEvent.setup();
    const action = vi.fn(async () =>
      formError('Escolha a confiança', { confidence: 'Escolha a confiança' }, { answer: 'B' }),
    );
    renderView(running(), action);

    await user.click(screen.getByRole('radio', { name: /Alternativa B:/ }));
    await user.click(screen.getByRole('button', { name: 'Responder' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Escolha a confiança');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.getByRole('radio', { name: /Alternativa B:/ })).toBeChecked();
  });

  it('shows the correction with icon, text, key, labels and no raw HTML — CA-36, CA-65', () => {
    const { container } = renderView(running({ question: null, feedback: FEEDBACK }));

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('ErrouVocê marcou A · Certeza');
    expect(status.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText('Gabarito: B')).toBeInTheDocument();
    expect(screen.getByText('Sua resposta').closest('.gb-option')).toHaveClass('gb-option--wrong');
    expect(screen.getByText('Comentário gerado por IA')).toBeInTheDocument();
    expect(screen.getByText(/Gabarito preliminar/)).toBeInTheDocument();
    expect(screen.getByText('fictício').tagName).toBe('STRONG');
    expect(container.querySelector('img')).toBeNull();
    const next = screen.getByRole('link', { name: 'Próxima questão' });
    expect(next).toHaveAttribute('href', '/questions/practice?topic=redes');
    expect(next).toHaveFocus();
  });

  it('offers only the ways out that apply to an empty filter, plus the external result — CA-38', () => {
    renderView(
      running({
        question: null,
        emptyState: {
          widenToOtherAgenciesHref: null,
          allBoardsHref: '/questions/practice?topic=redes&board=fcc%2Cfgv',
          removeYearCutHref: null,
          externalResultHref: '/questions/external',
        },
      }),
    );

    const empty = screen.getByText('Nenhuma questão para este filtro').closest('div')!;
    expect(within(empty).getByRole('link', { name: 'Todas as bancas' })).toBeInTheDocument();
    expect(within(empty).getAllByRole('link')).toHaveLength(2);
  });

  it('offers to log an external result from the empty state, with the topic link — CA-38', () => {
    renderView(
      running({
        question: null,
        emptyState: {
          widenToOtherAgenciesHref: null,
          allBoardsHref: null,
          removeYearCutHref: null,
          externalResultHref: '/questions/external?topic=redes',
        },
      }),
    );

    expect(screen.getByRole('link', { name: 'Lançar resultado externo' })).toHaveAttribute(
      'href',
      '/questions/external?topic=redes',
    );
  });

  it('sends the filter by GET and keeps the layer — CA-39', () => {
    const { container } = renderView(running());

    const form = container.querySelector('form[method="get"]')!;
    expect(form).toHaveAttribute('action', '/questions/practice');
    expect(form.querySelector('input[name="layer"]')).toHaveValue('courts');
    expect(screen.getByRole('checkbox', { name: 'FCC' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'FGV' })).not.toBeChecked();
  });

  it('lists the topics to choose, with warnings', () => {
    renderView({
      kind: 'choose_topic',
      warnings: ['Assuntos gerais ficam para uma versão futura.'],
      topics: [{ id: 'redes', name: 'Redes', eligibleCount: 1 }],
    });

    expect(screen.getByRole('link', { name: 'Redes' })).toHaveAttribute(
      'href',
      '/questions/practice?topic=redes',
    );
    expect(screen.getByText('1 questão')).toBeInTheDocument();
    expect(screen.getByText(/Assuntos gerais/)).toBeInTheDocument();
  });
});

describe('PracticeView — card notice (SPEC-023 CA-5, CA-8)', () => {
  const withStatus = (cardStatus: PracticeFeedback['cardStatus']) =>
    running({ question: null, feedback: { ...FEEDBACK, preliminaryKey: false, cardStatus } });

  it.each([
    ['created', 'Cartão criado para revisão.'],
    ['existing', 'Esta questão já tem cartão na revisão.'],
  ] as const)('says the card was %s, with a link to the review', (status, text) => {
    renderView(withStatus(status));

    expect(screen.getByText(text).closest('.gb-notice')).toHaveClass('gb-notice--info');
    expect(screen.getByRole('link', { name: 'Abrir a revisão' })).toHaveAttribute(
      'href',
      '/review',
    );
  });

  it('says the card waits for the final answer key, without a link', () => {
    renderView(withStatus('awaiting_final_key'));

    expect(
      screen.getByText('O cartão desta questão será criado quando o gabarito for definitivo.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir a revisão' })).not.toBeInTheDocument();
  });

  it('shows no card notice when there is none', () => {
    renderView(withStatus(null));

    expect(screen.queryByText(/[Cc]artão/)).not.toBeInTheDocument();
  });
});

describe('PracticeView error tutor link (SPEC-018 CA-22)', () => {
  const corrected = running({ question: null, feedback: FEEDBACK });

  it('links to the tutor when the page gives the address', () => {
    render(
      <PracticeView
        result={{ ok: true, value: corrected }}
        answerAction={idle}
        retryHref="/questions/practice"
        tutorHref="/questions/tutor?q=q-1"
      />,
    );
    expect(screen.getByRole('link', { name: 'Explicar com o tutor' })).toHaveAttribute(
      'href',
      '/questions/tutor?q=q-1',
    );
  });

  it('has no link without it', () => {
    renderView(corrected);
    expect(screen.queryByRole('link', { name: 'Explicar com o tutor' })).not.toBeInTheDocument();
  });
});
