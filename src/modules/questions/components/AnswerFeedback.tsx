import { CircleCheck, CircleMinus, CircleX, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { REVIEW_ROUTE } from '@/modules/review';
import { Notice, Tag } from '@/shared/ui';
import type { PracticeFeedback } from '../actions/get-practice';
import { CommentaryMarkdown } from './CommentaryMarkdown';
import { NextQuestionLink } from './NextQuestionLink';
import { QuestionChoices, spokenAnswer } from './QuestionChoices';
import { QuestionSheet } from './QuestionSheet';

const RESULTS = {
  correct: { label: 'Acertou', Icon: CircleCheck },
  wrong: { label: 'Errou', Icon: CircleX },
  blank: { label: 'Em branco', Icon: CircleMinus },
} as const;

const STATUS_ID = 'answer-result';

const CARD_NOTICES = {
  created: 'Cartão criado para revisão.',
  existing: 'Esta questão já tem cartão na revisão.',
  awaiting_final_key: 'O cartão desta questão será criado quando o gabarito for definitivo.',
} as const;

function CardNotice({ status }: { status: keyof typeof CARD_NOTICES }) {
  return (
    <Notice kind="info">
      <p>{CARD_NOTICES[status]}</p>
      {status === 'awaiting_final_key' ? null : <Link href={REVIEW_ROUTE}>Abrir a revisão</Link>}
    </Notice>
  );
}

const CONFIDENCE_LABELS = { guess: 'Chute', doubt: 'Dúvida', certain: 'Certeza' } as const;

/** The correction of an answer (CA-36, CA-65): never color alone. */
export function AnswerFeedback({
  feedback,
  nextHref,
  tutorHref,
}: {
  feedback: PracticeFeedback;
  nextHref: string;
  /** "Explicar com o tutor"; the page decides whether the answer qualifies (SPEC-018 CA-22). */
  tutorHref?: string;
}) {
  const { label, Icon } = RESULTS[feedback.result];
  const spoken = (letter: string) => spokenAnswer(feedback.format, letter);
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
        <QuestionChoices
          format={feedback.format}
          options={feedback.options}
          answerKey={feedback.answerKey}
          answer={feedback.answer}
        />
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
        {feedback.cardStatus === null ? null : <CardNotice status={feedback.cardStatus} />}
        {tutorHref === undefined ? null : (
          <p className="gb-answer-feedback__tutor">
            <Link href={tutorHref}>Explicar com o tutor</Link>
          </p>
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
