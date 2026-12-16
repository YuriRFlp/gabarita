import { Sparkles } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  CommentaryMarkdown,
  QuestionChoices,
  QuestionSheet,
  originLabel,
  spokenAnswer,
} from '@/modules/questions/client';
import { Tag } from '@/shared/ui';
import type { ReviewBack, ReviewCurrent, ReviewFront } from '../actions/get-review';
import { revealRoute } from '../actions/routes';
import { describeLastAnswer } from './format';
import { ReviewHeading } from './ReviewHeading';

type QuestionFront = Extract<ReviewFront, { type: 'question' }>;

function originOf({ origin }: QuestionFront): string {
  const { paper, number, source, reviewedAt } = origin;
  const names = new Map(paper ? [[paper.examBoardId, paper.examBoardName]] : []);
  return originLabel(names, { paper, number, source, reviewedAt });
}

function Front({ front, back }: { front: ReviewFront; back: ReviewBack | null }) {
  if (front.type === 'concept') {
    return (
      <div className="gb-question-sheet">
        <p className="gb-review__text">{front.front}</p>
      </div>
    );
  }
  const { question } = front;
  return (
    <QuestionSheet question={{ ...question, originLabel: originOf(front) }}>
      <QuestionChoices
        format={question.format}
        options={question.options}
        answerKey={back?.type === 'question' ? back.answerKey : null}
      />
    </QuestionSheet>
  );
}

function Back({ front, back }: { front: ReviewFront; back: ReviewBack }) {
  if (back.type === 'concept' || front.type === 'concept') {
    return back.type === 'concept' ? <p className="gb-review__text">{back.text}</p> : null;
  }
  const spoken = (letter: string) => spokenAnswer(front.question.format, letter);
  return (
    <>
      {back.answerKey === null ? null : (
        <p className="gb-answer-feedback__key">Gabarito: {spoken(back.answerKey)}</p>
      )}
      {back.lastAnswer === null ? null : (
        <p className="gb-review__text">{describeLastAnswer(back.lastAnswer, spoken)}</p>
      )}
      {back.commentaryMd === null ? null : (
        <div className="gb-answer-feedback__commentary">
          <h3 className="gb-answer-feedback__title">
            Comentário
            {back.commentaryByAI ? (
              <Tag variant="new">
                <Sparkles aria-hidden="true" strokeWidth={2} />
                Comentário gerado por IA
              </Tag>
            ) : null}
          </h3>
          <CommentaryMarkdown source={back.commentaryMd} />
        </div>
      )}
    </>
  );
}

type ReviewCardProps = {
  current: ReviewCurrent;
  focus: boolean;
  /** Replaces the "Mostrar resposta" link, which needs the server (offline review). */
  revealControl?: ((cardId: string) => ReactNode) | undefined;
};

function revealLink(cardId: string): ReactNode {
  return (
    <Link className="gb-button gb-button--primary" href={revealRoute(cardId)}>
      Mostrar resposta
    </Link>
  );
}

/** The current card: front with "Mostrar resposta", or front and back (CA-29, CA-30). */
export function ReviewCard({ current, focus, revealControl = revealLink }: ReviewCardProps) {
  const { cardId, front, revealed } = current;
  const back = revealed?.back ?? null;
  return (
    <div className="gb-review__current">
      <div className="gb-review__tags">
        <ReviewHeading key={`${cardId}-front`} focus={focus && back === null}>
          {front.type === 'concept' ? 'Conceito' : 'Pergunta'}
        </ReviewHeading>
        {current.kind === 'new' ? <Tag variant="new">Novo</Tag> : null}
        {current.overdue ? <Tag variant="overdue">Atrasado</Tag> : null}
      </div>
      <Front front={front} back={back} />
      {back === null ? (
        <div className="gb-form__actions">{revealControl(cardId)}</div>
      ) : (
        <section className="gb-review__back" aria-label="Verso do cartão">
          <ReviewHeading key={`${cardId}-back`} focus>
            Resposta
          </ReviewHeading>
          <Back front={front} back={back} />
        </section>
      )}
    </div>
  );
}
