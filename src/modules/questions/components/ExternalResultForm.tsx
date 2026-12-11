'use client';

import { Fragment, useActionState, useEffect, useRef } from 'react';
import { Button, Field, Notice, SelectField } from '@/shared/ui';
import { INITIAL_FORM_STATE, type FormState } from '../actions/form-state';
import type { ExternalResults } from '../actions/get-external-results';
import { MAX_EXTERNAL_QUESTION_COUNT, MAX_PLATFORM_LENGTH } from '../domain';

export type ExternalResultAction = (previous: FormState, formData: FormData) => Promise<FormState>;

export type ExternalResultFormProps = {
  topics: ExternalResults['topics'];
  examBoards: ExternalResults['examBoards'];
  platforms: ExternalResults['platforms'];
  defaults: ExternalResults['defaults'];
  /** A Server Action received from a Server Component, so the form also posts without JavaScript. */
  action: ExternalResultAction;
};

/** Only the result: there is no field for statement, options or commentary (CA-55). */
export function ExternalResultForm({
  topics,
  examBoards,
  platforms,
  defaults,
  action,
}: ExternalResultFormProps) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  const notice = useRef<HTMLDivElement>(null);
  const error = state.status === 'error';
  const values = error ? state.values : {};
  const fieldErrors = error ? state.fieldErrors : {};

  useEffect(() => {
    if (state.status === 'error') notice.current?.focus();
  }, [state]);

  return (
    <form action={submit} className="gb-form" aria-busy={pending}>
      {error ? (
        <Notice kind="error" ref={notice} tabIndex={-1} resetKey={state}>
          {state.message}
        </Notice>
      ) : null}
      {/* React resets an uncontrolled form after the action; the key remounts the fields with what was typed. */}
      <Fragment key={JSON.stringify(values)}>
        <SelectField
          id="external-topic"
          name="topicId"
          label="Assunto"
          defaultValue={values.topicId ?? defaults.topicId ?? topics[0]?.id}
          error={fieldErrors.topicId}
        >
          {topics.map((topic) => (
            <option key={topic.id} value={topic.id}>
              {topic.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id="external-board"
          name="examBoardId"
          label="Banca"
          defaultValue={values.examBoardId ?? ''}
          error={fieldErrors.examBoardId}
        >
          <option value="">Não informada</option>
          {examBoards.map((board) => (
            <option key={board.id} value={board.id}>
              {board.name}
            </option>
          ))}
        </SelectField>
        <Field
          id="external-platform"
          name="platform"
          label="Plataforma (opcional)"
          list="external-platforms"
          maxLength={MAX_PLATFORM_LENGTH}
          autoComplete="off"
          defaultValue={values.platform ?? ''}
          error={fieldErrors.platform}
        />
        <datalist id="external-platforms">
          {platforms.map((platform) => (
            <option key={platform} value={platform} />
          ))}
        </datalist>
        <Field
          id="external-count"
          name="questionCount"
          label="Questões resolvidas"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_EXTERNAL_QUESTION_COUNT}
          required
          defaultValue={values.questionCount ?? ''}
          error={fieldErrors.questionCount}
        />
        <Field
          id="external-correct"
          name="correctCount"
          label="Acertos"
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_EXTERNAL_QUESTION_COUNT}
          required
          defaultValue={values.correctCount ?? ''}
          error={fieldErrors.correctCount}
        />
        <Field
          id="external-guessed"
          name="guessedCorrectCount"
          label="Dos acertos, quantos foram no chute"
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_EXTERNAL_QUESTION_COUNT}
          aria-describedby="external-guessed-help"
          defaultValue={values.guessedCorrectCount ?? '0'}
          error={fieldErrors.guessedCorrectCount}
        />
        <p id="external-guessed-help" className="gb-practice-hint">
          Chute não conta como acerto firme no domínio.
        </p>
        <Field
          id="external-date"
          name="answeredOn"
          label="Resolvidas em"
          type="date"
          required
          defaultValue={values.answeredOn ?? defaults.answeredOn}
          error={fieldErrors.answeredOn}
        />
      </Fragment>
      <div className="gb-form__actions">
        <Button type="submit" disabled={pending}>
          Registrar resultado
        </Button>
      </div>
    </form>
  );
}
