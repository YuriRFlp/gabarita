'use client';

import { useState, type ChangeEvent, type ReactNode } from 'react';
import { Button, CheckboxField, CopyButton, Notice } from '@/shared/ui';
import { formatCount } from '../actions/display';
import { TUTORING_FIELDS } from '../actions/form-state';
import type { TutoringPreview as Preview, TutoringPreviewItem } from '../actions/get-tutoring';
import { Explanation, outdatedSentence, Statement, TutoringSources } from './TutoringExplanation';

function Outdated({ item }: { item: TutoringPreviewItem }) {
  if (item.outdated === null) return null;
  return (
    <>
      <Notice kind="info" dismissible={false}>
        <p>{outdatedSentence(item.outdated)}</p>
        <p>Nenhum cartão será criado para esta questão</p>
      </Notice>
      {item.outdatedSnippet === null ? null : (
        <>
          {/* Selectable text is the way to copy without JavaScript. */}
          <pre
            className="gb-tutor-pack"
            role="region"
            aria-label={`Trecho para o arquivo da prova, questão ${item.order}`}
            tabIndex={0}
          >
            {item.outdatedSnippet}
          </pre>
          <CopyButton text={item.outdatedSnippet} label="Copiar para o arquivo da prova" />
        </>
      )}
    </>
  );
}

export type TutoringPreviewProps = {
  requestId: string;
  preview: Preview;
  /** The confirm action of the caller's useActionState, which outlives this preview. */
  action: (formData: FormData) => void;
  pending: boolean;
  /** Shown beside the import button; it must not submit this form. */
  secondaryAction?: ReactNode;
};

/** Check of the pasted response before importing (CA-19, CA-20). */
export function TutoringPreview({
  requestId,
  preview,
  action,
  pending,
  secondaryAction,
}: TutoringPreviewProps) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(
    () => new Set(preview.items.flatMap((item) => item.cards.map((card) => card.checkKey))),
  );

  function handleChange(event: ChangeEvent<HTMLFormElement>) {
    const marked = new FormData(event.currentTarget).getAll(TUTORING_FIELDS.card);
    setChecked(new Set(marked.map(String)));
  }

  return (
    <form action={action} onChange={handleChange} className="gb-form" aria-busy={pending}>
      <input type="hidden" name={TUTORING_FIELDS.requestId} value={requestId} />
      <div className="gb-tutor-items">
        {preview.items.map((item, index) => (
          <details key={item.questionId} className="gb-tutor-item" open={index === 0}>
            <summary>Questão {item.order}</summary>
            <div className="gb-tutor-item__body">
              <Statement statement={item.statement} />
              <Outdated item={item} />
              <Explanation item={item} />
              <TutoringSources sources={item.sources} sourceUnknown={item.sourceUnknown} />
              {item.cards.length === 0 ? null : (
                <>
                  <h3 className="gb-tutor-item__title">Cartões</h3>
                  <ul className="gb-tutor-list">
                    {item.cards.map((card) => (
                      <li key={card.checkKey}>
                        <CheckboxField
                          id={`card-${card.checkKey}`}
                          label={card.front}
                          hint={card.composedBack}
                          name={TUTORING_FIELDS.card}
                          value={card.checkKey}
                          // Follows the marks so that the reset React does after an action keeps them.
                          defaultChecked={checked.has(card.checkKey)}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </details>
        ))}
      </div>
      <div className="gb-form__actions">
        <Button type="submit" loading={pending}>
          Importar {formatCount(checked.size, 'cartão', 'cartões')}
        </Button>
        {secondaryAction}
      </div>
    </form>
  );
}
