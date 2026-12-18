'use client';

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from 'react';
import { Button, CheckboxField, Field, Notice, SelectField, useHydrated } from '@/shared/ui';
import {
  INITIAL_STUDY_TARGET_STATE,
  type StudyTargetFormState,
} from '../actions/study-target-schema';
import { FINAL_STRETCH_WEEKS, examDateRange, type StudyTarget } from '../domain';

type SaveAction = (
  previous: StudyTargetFormState,
  formData: FormData,
) => Promise<StudyTargetFormState>;

export type StudyTargetFormProps = {
  target: StudyTarget;
  examOptions: ReadonlyArray<{ id: string; label: string }>;
  /** A Server Action received from a Server Component, so the form also posts without JavaScript. */
  action: SaveAction;
  /** Instant of the server render; bounds the date picker to the days the server accepts. */
  now: Date;
  /** Shown at the top of the block, e.g. the exam date notice. */
  notice?: ReactNode;
};

type FormValues = { examId: string; published: boolean; examDate: string };

/** A saved target that is no longer active has no option in the list: start from "Nenhum". */
function valuesFrom(
  target: StudyTarget,
  examOptions: StudyTargetFormProps['examOptions'],
): FormValues {
  const offered = examOptions.some((option) => option.id === target.targetExamId);
  return {
    examId: offered ? (target.targetExamId ?? '') : '',
    published: offered && target.targetNoticePublished,
    examDate: offered ? (target.targetExamDate ?? '') : '',
  };
}

const targetKey = (target: StudyTarget) =>
  `${target.targetExamId}|${target.targetNoticePublished}|${target.targetExamDate}`;

export function StudyTargetForm({
  target,
  examOptions,
  action,
  now,
  notice,
}: StudyTargetFormProps) {
  const [state, submit, pending] = useActionState(action, INITIAL_STUDY_TARGET_STATE);
  const [values, setValues] = useState(() => valuesFrom(target, examOptions));
  const [shownKey, setShownKey] = useState(() => targetKey(target));
  // After a save the page comes back revalidated: show what the server stored, e.g. the date it
  // dropped because the target changed (SPEC-019 Q11). A refusal does not revalidate, so the
  // choices stay as typed.
  if (shownKey !== targetKey(target)) {
    setShownKey(targetKey(target));
    setValues(valuesFrom(target, examOptions));
  }
  const { examId, published, examDate } = values;
  const change = (next: Partial<FormValues>) => setValues((current) => ({ ...current, ...next }));
  // Without JavaScript the box and the date stay enabled, so the server can answer with the
  // validation message.
  const hydrated = useHydrated();
  const noTarget = examId === '';
  const { earliest, latest } = examDateRange(now);
  const savedDate = target.targetExamDate;
  const dateError = state.status === 'error' ? state.fieldErrors?.targetExamDate : undefined;

  // With `action` alone, React resets the form after the action and the controlled fields would
  // show the DOM defaults ("Nenhum") while the state keeps the choice. Dispatching from onSubmit
  // skips that reset; `action` stays for the post without JavaScript.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => submit(formData));
  }

  return (
    <div className="gb-page-section__body">
      <h3 className="gb-page-section__block-title">Concurso-alvo</h3>
      {notice}
      <form action={submit} onSubmit={handleSubmit} className="gb-form" aria-busy={pending}>
        {state.status === 'saved' ? (
          <Notice kind="success" resetKey={state}>
            {state.message}
          </Notice>
        ) : null}
        {state.status === 'error' ? (
          <Notice kind="error" resetKey={state}>
            {state.message}
          </Notice>
        ) : null}
        <SelectField
          id="target-exam"
          name="targetExamId"
          label="Concurso-alvo"
          value={examId}
          // The date belongs to the exam it was set for (SPEC-019 Q11).
          onChange={(event) => change({ examId: event.target.value, examDate: '' })}
        >
          <option value="">Nenhum</option>
          {examOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </SelectField>
        <CheckboxField
          id="target-notice-published"
          name="targetNoticePublished"
          label="O edital do concurso-alvo foi publicado"
          hint="O plano do dia só inclui assuntos pós-edital depois que o edital do concurso-alvo for publicado."
          checked={published && !(hydrated && noTarget)}
          disabled={hydrated && noTarget}
          onChange={(event) => change({ published: event.target.checked })}
        />
        <Field
          id="target-exam-date"
          name="targetExamDate"
          type="date"
          label="Data da prova (opcional)"
          hint={`Com a data, todo cartão passa por uma revisão nas ${FINAL_STRETCH_WEEKS} semanas antes da prova.`}
          // A date saved before today must not stop the form (the server keeps it as it is); a
          // past date typed now must, so only the saved one widens the range.
          min={savedDate !== null && savedDate < earliest ? savedDate : earliest}
          max={latest}
          value={examDate}
          disabled={hydrated && noTarget}
          error={dateError}
          onChange={(event) => change({ examDate: event.target.value })}
        />
        <div className="gb-form__actions">
          <Button type="submit" disabled={pending}>
            Salvar concurso-alvo
          </Button>
        </div>
      </form>
    </div>
  );
}
