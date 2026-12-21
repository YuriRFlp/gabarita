import { CircleCheck, CircleX } from 'lucide-react';
import { CommentaryMarkdown, RichText, spokenAnswer } from '@/modules/questions/client';
import { Notice, Tag } from '@/shared/ui';
import type { TutoringExplanationItem } from '../actions/get-tutoring';
import type { CardCitation } from '../domain';

const VERDICTS = {
  correct: { label: 'Correta', Icon: CircleCheck },
  wrong: { label: 'Errada', Icon: CircleX },
} as const;

type ExplanationContent = Pick<
  TutoringExplanationItem,
  'format' | 'answerKey' | 'whyCorrect' | 'options' | 'exactPoint'
>;

/** Why the key is right and each other option is wrong, in the preview and after import. */
export function Explanation({ item }: { item: ExplanationContent }) {
  return (
    <>
      <h3 className="gb-tutor-item__title">
        Gabarito: {spokenAnswer(item.format, item.answerKey)}
      </h3>
      <CommentaryMarkdown source={item.whyCorrect} />
      {item.options === null ? null : (
        <ul className="gb-tutor-item__list">
          {item.options.map((option) => {
            const { label, Icon } = VERDICTS[option.verdict];
            return (
              <li key={option.letter}>
                <p className={`gb-tutor-verdict gb-tutor-verdict--${option.verdict}`}>
                  <Icon aria-hidden="true" strokeWidth={2} />
                  <span>
                    {option.letter}: {label}
                  </span>
                </p>
                <CommentaryMarkdown source={option.why} />
              </li>
            );
          })}
        </ul>
      )}
      {item.exactPoint === null ? null : (
        <>
          <h3 className="gb-tutor-item__title">Ponto exato</h3>
          <CommentaryMarkdown source={item.exactPoint} />
        </>
      )}
    </>
  );
}

export function TutoringSources({
  sources,
  sourceUnknown,
}: {
  sources: ReadonlyArray<CardCitation>;
  sourceUnknown: boolean;
}) {
  return (
    <>
      <h3 className="gb-tutor-item__title">Fontes</h3>
      {sourceUnknown ? <p>A IA não indicou fonte</p> : null}
      {sources.length === 0 ? null : (
        <ul className="gb-tutor-item__list">
          {sources.map((source, index) => (
            <li key={index}>
              {source.text}{' '}
              {source.certainty === 'uncertain' ? <Tag>Fonte não confirmada</Tag> : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function outdatedSentence(outdated: { reason: string; replacedBy: string }): string {
  return `Possivelmente desatualizada: ${outdated.reason} · substituída por ${outdated.replacedBy}`;
}

export function Statement({ statement }: { statement: string }) {
  return (
    <div className="gb-question-sheet__stem">
      <RichText source={statement} />
    </div>
  );
}

/** The read-only explanation of an imported tutoring (CA-21). */
export function TutoringExplanation({ items }: { items: ReadonlyArray<TutoringExplanationItem> }) {
  return (
    <div className="gb-tutor-items">
      {items.map((item, index) => (
        <details key={item.questionId} className="gb-tutor-item" open={index === 0}>
          <summary>Questão {item.order}</summary>
          <div className="gb-tutor-item__body">
            {item.statement === null ? (
              <p>Esta questão não está mais no banco.</p>
            ) : (
              <Statement statement={item.statement} />
            )}
            {item.outdated === null ? null : (
              <Notice kind="info" dismissible={false}>
                <p>{outdatedSentence(item.outdated)}</p>
              </Notice>
            )}
            <Explanation item={item} />
            <TutoringSources sources={item.sources} sourceUnknown={item.sourceUnknown} />
          </div>
        </details>
      ))}
    </div>
  );
}
