'use client';

import { useActionState, useEffect, useRef } from 'react';
import { Button, ConfidencePicker, Notice, Option } from '@/shared/ui';
import { INITIAL_FORM_STATE, type FormState } from '../actions/form-state';
import type { PracticeQuestion } from '../actions/get-practice';
import type { PracticeUrlFilter } from '../actions/routes';
import { CONFIDENCE_LEVELS } from '../domain';
import { QuestionSheet, stemId } from './QuestionSheet';
import { RichText } from './RichText';

export type AnswerAction = (previous: FormState, formData: FormData) => Promise<FormState>;

const TRUE_FALSE = [
  { letter: 'C', label: 'Certo' },
  { letter: 'E', label: 'Errado' },
] as const;

export type AnswerFormProps = {
  question: PracticeQuestion;
  filter: PracticeUrlFilter;
  /** Written by the server; time_sec is measured from it (CA-35). */
  shownAt: string;
  /** A Server Action received from a Server Component, so the form also posts without JavaScript. */
  action: AnswerAction;
};

export function AnswerForm({ question, filter, shownAt, action }: AnswerFormProps) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  const notice = useRef<HTMLDivElement>(null);
  const values = state.status === 'error' ? state.values : {};
  const trueFalse = question.format === 'true_false';

  useEffect(() => {
    if (state.status === 'error') notice.current?.focus();
  }, [state]);

  return (
    <form action={submit} className="gb-form" aria-busy={pending}>
      {state.status === 'error' ? (
        <Notice kind="error" ref={notice} tabIndex={-1} resetKey={state}>
          {state.message}
        </Notice>
      ) : null}
      <input type="hidden" name="questionId" value={question.id} />
      <input type="hidden" name="shownAt" value={shownAt} />
      <input type="hidden" name="topic" value={filter.topicId} />
      <input type="hidden" name="board" value={filter.examBoardIds?.join(',') ?? ''} />
      <input type="hidden" name="layer" value={filter.layer ?? ''} />
      <input type="hidden" name="since" value={filter.sinceYear ?? ''} />
      <QuestionSheet question={question}>
        <fieldset aria-describedby={stemId(question)}>
          <legend className="gb-question-sheet__legend">
            {trueFalse ? 'Seu julgamento' : 'Alternativas'}
          </legend>
          <ul className="gb-question-sheet__options">
            {trueFalse
              ? TRUE_FALSE.map((option) => (
                  <li key={option.letter}>
                    <Option
                      letter={option.letter}
                      spokenPrefix={null}
                      name="answer"
                      value={option.letter}
                      defaultChecked={values.answer === option.letter}
                    >
                      {option.label}
                    </Option>
                  </li>
                ))
              : question.options?.map((option) => (
                  <li key={option.letter}>
                    <Option
                      letter={option.letter}
                      name="answer"
                      value={option.letter}
                      defaultChecked={values.answer === option.letter}
                    >
                      <RichText source={option.text} inOption />
                    </Option>
                  </li>
                ))}
          </ul>
        </fieldset>
        <ConfidencePicker
          id="confidence"
          defaultValue={CONFIDENCE_LEVELS.find((level) => level === values.confidence)}
          error={state.status === 'error' ? state.fieldErrors.confidence : undefined}
        />
      </QuestionSheet>
      <div className="gb-form__actions">
        <Button type="submit" name="intent" value="answer" disabled={pending}>
          Responder
        </Button>
        {trueFalse ? (
          <Button type="submit" variant="secondary" name="intent" value="blank" disabled={pending}>
            Deixar em branco
          </Button>
        ) : null}
      </div>
      {trueFalse ? (
        <p className="gb-practice-hint">
          Em branco não conta como acerto nem como erro e não pede confiança.
        </p>
      ) : null}
    </form>
  );
}
