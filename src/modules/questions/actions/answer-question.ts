'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createCardForAnswer } from '@/modules/review';
import { insertAnswer, readQuestion } from '../data/questions-repository';
import {
  PRACTICE_LAYERS,
  computeTimeSpent,
  gradeAnswer,
  isEligibleContent,
  type GradingError,
} from '../domain';
import { formError, type FormState } from './form-state';
import {
  answerFormSchema,
  describeAnswerFormError,
  toPracticeResponse,
} from './practice-query-schema';
import { practiceRoute, type PracticeUrlFilter } from './routes';
import { formText, requireUser } from './session';

const INVALID_FORM_MESSAGE =
  'Não foi possível ler a resposta. Recarregue a questão e tente de novo.';
const NOT_FOUND_MESSAGE = 'Questão não encontrada.';
const NOT_AVAILABLE_MESSAGE = 'Esta questão não está disponível para a prática.';
const SAVE_FAILED_MESSAGE = 'Não foi possível registrar a resposta. Tente de novo.';
const GRADING_MESSAGES: Record<GradingError, string> = {
  annulled: NOT_AVAILABLE_MESSAGE,
  invalid_answer: 'Escolha uma das alternativas da questão.',
  blank_not_allowed: 'Só questões de Certo/Errado podem ficar em branco.',
};

const FIELDS = [
  'questionId',
  'intent',
  'answer',
  'confidence',
  'shownAt',
  'topic',
  'board',
  'layer',
  'since',
];

function urlFilterOf(form: {
  topic?: string;
  board?: string;
  layer?: string;
  since?: string;
}): PracticeUrlFilter | null {
  if (!form.topic) return null;
  const layer = PRACTICE_LAYERS.find((candidate) => candidate === form.layer);
  const since = Number(form.since);
  const boards = form.board
    ?.split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '');
  return {
    topicId: form.topic,
    ...(boards && boards.length > 0 ? { examBoardIds: boards } : {}),
    ...(layer ? { layer } : {}),
    ...(form.since && Number.isInteger(since) ? { sinceYear: since } : {}),
  };
}

/**
 * "Responder" (intent answer) and "Deixar em branco" (intent blank) of the practice (CA-33 to
 * CA-35): grades in the domain, stores the answer without session or mock exam, creates its review
 * card when docs/04 asks for one, then shows the correction through ?answer=<id> keeping the filter.
 */
export async function answerQuestion(_previous: FormState, formData: FormData): Promise<FormState> {
  const entries: Record<string, string | undefined> = {};
  for (const name of FIELDS) {
    const value = formText(formData, name);
    entries[name] = value === '' ? undefined : value;
  }
  const parsed = answerFormSchema.safeParse(entries);
  if (!parsed.success) return formError(INVALID_FORM_MESSAGE);

  const response = toPracticeResponse(parsed.data);
  if (!response.ok) {
    const message = describeAnswerFormError(response.error);
    const field = response.error === 'missing_confidence' ? 'confidence' : 'answer';
    return formError(
      message,
      { [field]: message },
      {
        ...(parsed.data.answer ? { answer: parsed.data.answer } : {}),
        ...(parsed.data.confidence ? { confidence: parsed.data.confidence } : {}),
      },
    );
  }

  const { client, userId } = await requireUser();
  const question = await readQuestion(client, parsed.data.questionId);
  if (!question.ok) return formError(SAVE_FAILED_MESSAGE);
  if (question.value === null) return formError(NOT_FOUND_MESSAGE);
  const stored = question.value;
  const eligible = isEligibleContent({
    source: stored.source,
    annulled: stored.annulled,
    reviewed: stored.reviewedAt !== null,
    outdated: stored.outdated !== null,
  });
  if (!eligible) return formError(NOT_AVAILABLE_MESSAGE);

  const graded = gradeAnswer(stored, response.value);
  if (!graded.ok) return formError(GRADING_MESSAGES[graded.error]);

  const now = new Date();
  const inserted = await insertAnswer(client, userId, {
    questionId: stored.id,
    graded: graded.value,
    timeSec: computeTimeSpent(new Date(parsed.data.shownAt), now),
    answeredAt: now,
  });
  if (!inserted.ok) return formError(SAVE_FAILED_MESSAGE);

  // A failure here does not undo the answer: opening /review creates the card (SPEC-023 CA-4).
  await createCardForAnswer(client, userId, {
    question: {
      id: stored.id,
      source: stored.source,
      annulled: stored.annulled,
      outdated: stored.outdated !== null,
      answerKeyStatus: stored.paper?.answerKeyStatus ?? null,
    },
    answer: { ...graded.value, answeredAt: now },
  });

  revalidatePath('/topics', 'layout');
  const filter = urlFilterOf(parsed.data) ?? { topicId: stored.topics[0]?.topicId ?? '' };
  redirect(practiceRoute(filter, inserted.id));
}
