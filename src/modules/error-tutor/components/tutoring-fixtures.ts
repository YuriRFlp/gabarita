import type { Tutoring, TutoringPreview } from '../actions/get-tutoring';
import type { TutoringSelection } from '../actions/get-tutoring-selection';
import type { TutoringAction } from './SelectionForm';

export const idle: TutoringAction = async (previous) => previous;

export type ReadySelection = Extract<TutoringSelection, { kind: 'ready' }>;
export type OpenTutoring = Extract<Tutoring, { kind: 'open' }>;

export function readySelection(changes: Partial<ReadySelection> = {}): ReadySelection {
  return {
    kind: 'ready',
    maxQuestions: 10,
    candidates: [
      {
        questionId: 'q1',
        answerId: 'a1',
        answeredAt: new Date('2027-03-10T15:00:00Z'),
        outcome: 'wrong',
        statementExcerpt: 'Enunciado fictício sobre índices',
        topicNames: ['Banco de dados'],
        checked: true,
      },
      {
        questionId: 'q2',
        answerId: 'a2',
        answeredAt: new Date('2027-03-10T02:00:00Z'),
        outcome: 'correct_guess',
        statementExcerpt: 'Enunciado fictício sobre riscos',
        topicNames: ['Segurança'],
        checked: false,
      },
    ],
    explained: null,
    openRequests: [],
    imported: [],
    ...changes,
  };
}

const ITEM: TutoringPreview['items'][number] = {
  questionId: 'q1',
  order: 1,
  format: 'multiple_choice',
  answerKey: 'B',
  statement: 'Enunciado fictício sobre índices',
  whyCorrect: 'Explicação **fictícia** <img src=x onerror=alert(1)>',
  options: [
    { letter: 'A', verdict: 'wrong', why: 'Porque A falha.' },
    { letter: 'B', verdict: 'correct', why: 'Porque B vale.' },
  ],
  exactPoint: null,
  sources: [{ text: 'Norma fictícia 1.2', certainty: 'uncertain' }],
  sourceUnknown: false,
  outdated: null,
  outdatedSnippet: null,
  cards: [
    {
      index: 1,
      front: 'Frente um',
      back: 'Verso um',
      topicId: 'banco_dados',
      subtopic: 'Índices',
      citation: null,
      checkKey: 'q1:1',
      composedBack: 'Verso um (Fonte não confirmada)',
    },
    {
      index: 2,
      front: 'Frente dois',
      back: 'Verso dois',
      topicId: 'banco_dados',
      subtopic: 'Índices',
      citation: null,
      checkKey: 'q1:2',
      composedBack: 'Verso dois (Fonte não confirmada)',
    },
  ],
};

export const PREVIEW: TutoringPreview = {
  cardCount: 2,
  items: [
    ITEM,
    {
      ...ITEM,
      questionId: 'q3',
      order: 2,
      format: 'true_false',
      answerKey: 'E',
      options: null,
      exactPoint: 'O item troca a ordem.',
      sources: [],
      sourceUnknown: true,
      outdated: { reason: 'Norma revogada', replacedBy: 'Norma nova' },
      outdatedSnippet: '{"source_key":"prova-ficticia"}',
      cards: [],
    },
  ],
};

export function openTutoring(changes: Partial<OpenTutoring> = {}): OpenTutoring {
  return {
    kind: 'open',
    id: 'r1',
    createdAt: new Date('2027-03-10T15:00:00Z'),
    prompt: 'Pacote fictício',
    questionCount: 2,
    pastedResponse: null,
    check: null,
    ...changes,
  };
}
