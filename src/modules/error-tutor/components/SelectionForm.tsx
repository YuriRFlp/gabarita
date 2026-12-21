'use client';

import { CircleCheck, CircleMinus, CircleX } from 'lucide-react';
import { useActionState, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Button, CheckboxField, EmptyState, Notice } from '@/shared/ui';
import { formatDay } from '../actions/display';
import {
  INITIAL_TUTORING_FORM_STATE,
  TUTORING_FIELDS,
  type TutoringFormState,
} from '../actions/form-state';
import type { TutoringSelectionEntry } from '../actions/get-tutoring-selection';
import type { TutoringOutcome } from '../domain';

export type TutoringAction = (
  previous: TutoringFormState,
  formData: FormData,
) => Promise<TutoringFormState>;

const OUTCOMES: Record<TutoringOutcome, { label: string; Icon: typeof CircleX }> = {
  wrong: { label: 'Errou', Icon: CircleX },
  blank: { label: 'Deixou em branco', Icon: CircleMinus },
  correct_guess: { label: 'Acertou no chute', Icon: CircleCheck },
  correct_doubt: { label: 'Acertou com dúvida', Icon: CircleCheck },
};

export type SelectionFormProps = {
  candidates: ReadonlyArray<TutoringSelectionEntry>;
  maxQuestions: number;
  /** A Server Action received from a Server Component, so the form also posts without JavaScript. */
  action: TutoringAction;
};

export function SelectionForm({ candidates, maxQuestions, action }: SelectionFormProps) {
  const [state, submit, pending] = useActionState(action, INITIAL_TUTORING_FORM_STATE);
  const notice = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        (state.status === 'error' ? state.selected : undefined) ??
          candidates.filter((entry) => entry.checked).map((entry) => entry.questionId),
      ),
  );

  useEffect(() => {
    if (state.status === 'error') notice.current?.focus();
  }, [state]);

  if (candidates.length === 0) {
    return <EmptyState title="Nada para explicar nos últimos 30 dias" />;
  }

  // Read from the whole form, so boxes ticked before hydration are counted too.
  function handleChange(event: ChangeEvent<HTMLFormElement>) {
    const chosen = new FormData(event.currentTarget).getAll(TUTORING_FIELDS.question);
    setSelected(new Set(chosen.map(String)));
  }

  return (
    <form action={submit} onChange={handleChange} className="gb-form" aria-busy={pending}>
      {state.status === 'error' ? (
        <Notice kind="error" ref={notice} tabIndex={-1} resetKey={state}>
          {state.message}
        </Notice>
      ) : null}
      <ul className="gb-tutor-list">
        {candidates.map((entry) => {
          const { label, Icon } = OUTCOMES[entry.outcome];
          const metaId = `tutor-meta-${entry.questionId}`;
          return (
            <li key={entry.questionId}>
              <CheckboxField
                id={`tutor-${entry.questionId}`}
                label={entry.statementExcerpt}
                name={TUTORING_FIELDS.question}
                value={entry.questionId}
                // Follows the selection so that the reset React does after an action keeps it.
                defaultChecked={selected.has(entry.questionId)}
                aria-describedby={metaId}
              />
              <p className="gb-tutor-meta" id={metaId}>
                <span className="gb-tutor-meta__outcome">
                  <Icon aria-hidden="true" strokeWidth={2} />
                  {label}
                </span>{' '}
                <span>{[...entry.topicNames, formatDay(entry.answeredAt)].join(' · ')}</span>
              </p>
            </li>
          );
        })}
      </ul>
      <p className="gb-practice-hint" aria-live="polite">
        {selected.size} de {maxQuestions} escolhidas
        {selected.size > maxQuestions ? `. Escolha até ${maxQuestions} questões.` : ''}
      </p>
      <div className="gb-form__actions">
        <Button type="submit" loading={pending}>
          Gerar pacote
        </Button>
      </div>
    </form>
  );
}
