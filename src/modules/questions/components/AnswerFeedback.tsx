import { CircleCheck, CircleMinus, CircleX, Sparkles } from 'lucide-react';
import { Notice, Option, Tag } from '@/shared/ui';
import type { PracticeFeedback } from '../actions/get-practice';
import { CommentaryMarkdown } from './CommentaryMarkdown';
import { NextQuestionLink } from './NextQuestionLink';
import { QuestionSheet } from './QuestionSheet';
import { RichText } from './RichText';

const RESULTS = {
  correct: { label: 'Acertou', Icon: CircleCheck },
  wrong: { label: 'Errou', Icon: CircleX },
  blank: { label: 'Em branco', Icon: CircleMinus },
} as const;

const STATUS_ID = 'answer-result';

const CONFIDENCE_LABELS = { guess: 'Chute', doubt: 'Dúvida', certain: 'Certeza' } as const;

const TRUE_FALSE_LABELS: Record<string, string> = { C: 'Certo', E: 'Errado' };

type Review = { result: 'correct' | 'wrong'; status: string } | Record<string, never>;

function reviewOf(feedback: PracticeFeedback, letter: string): Review {
  if (letter === feedback.answerKey) return { result: 'correct', status: 'Gabarito' };
  if (letter === feedback.answer) return { result: 'wrong', status: 'Sua resposta' };
  return {};
}

/** The correction of an answer (CA-36, CA-65): never color alone. */
export function AnswerFeedback({
  feedback,
  nextHref,
}: {
  feedback: PracticeFeedback;
  nextHref: string;
}) {
  const { label, Icon } = RESULTS[feedback.result];
  const trueFalse = feedback.format === 'true_false';
  const spoken = (letter: string) => (trueFalse ? (TRUE_FALSE_LABELS[letter] ?? letter) : letter);
  const choices = trueFalse
    ? ['C', 'E'].map((letter) => ({ letter, text: TRUE_FALSE_LABELS[letter]! }))
    : (feedback.options ?? []);
  const detail = [
    feedback.answer === null ? null : `Você marcou ${spoken(feedback.answer)}`,
    feedback.confidence === null
      ? 'Sem confiança registrada'
      : CONFIDENCE_LABELS[feedback.confidence],
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <QuestionSheet question={feedback}>
        <ul className="gb-question-sheet__options">
          {choices.map((choice) => (
            <li key={choice.letter}>
              <Option
                mode="review"
                letter={choice.letter}
                spokenPrefix={trueFalse ? null : undefined}
                {...reviewOf(feedback, choice.letter)}
              >
                <RichText source={choice.text} inOption />
              </Option>
            </li>
          ))}
        </ul>
      </QuestionSheet>
      <section className="gb-answer-feedback" aria-label="Correção">
        <p
          id={STATUS_ID}
          role="status"
          className={`gb-answer-feedback__status gb-answer-feedback__status--${feedback.result}`}
        >
          <Icon aria-hidden="true" strokeWidth={2} />
          <span>{label}</span>
          <span className="gb-answer-feedback__detail">{detail}</span>
        </p>
        {feedback.preliminaryKey ? (
          <Notice kind="info" dismissible={false}>
            Gabarito preliminar: pode mudar após os recursos.
          </Notice>
        ) : null}
        {feedback.answerKey === null ? null : (
          <p className="gb-answer-feedback__key">Gabarito: {spoken(feedback.answerKey)}</p>
        )}
        {feedback.commentaryMd === null ? null : (
          <div className="gb-answer-feedback__commentary">
            <h2 className="gb-answer-feedback__title">
              Comentário
              {feedback.commentaryByAI ? (
                <Tag variant="new">
                  <Sparkles aria-hidden="true" strokeWidth={2} />
                  Comentário gerado por IA
                </Tag>
              ) : null}
            </h2>
            <CommentaryMarkdown source={feedback.commentaryMd} />
          </div>
        )}
        <div className="gb-form__actions">
          <NextQuestionLink href={nextHref} describedBy={STATUS_ID} />
        </div>
      </section>
    </>
  );
}
