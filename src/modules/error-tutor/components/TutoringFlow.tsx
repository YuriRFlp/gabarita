'use client';

import Link from 'next/link';
import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { REVIEW_ROUTE } from '@/modules/review/client';
import {
  Button,
  ConfirmDialog,
  CopyButton,
  Notice,
  PageSection,
  TextareaField,
  useHydrated,
} from '@/shared/ui';
import { formatCount, formatDay } from '../actions/display';
import {
  INITIAL_TUTORING_FORM_STATE,
  TUTORING_FIELDS,
  TUTORING_MESSAGES,
  type TutoringFormState,
} from '../actions/form-state';
import type { Tutoring } from '../actions/get-tutoring';
import { TUTOR_ROUTE, tutoringHref } from '../actions/routes';
import type { TutoringIssue } from '../domain';
import type { TutoringAction } from './SelectionForm';
import { TutoringExplanation } from './TutoringExplanation';
import { TutoringPreview } from './TutoringPreview';

const DISCARD_QUESTION =
  'As questões deste pacote voltam a aparecer na seleção. A resposta colada não será importada.';

function ErrorNotice({
  state,
  message,
  issues,
}: {
  state: TutoringFormState;
  message: string;
  issues?: ReadonlyArray<TutoringIssue>;
}) {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status === 'error') notice.current?.focus();
  }, [state]);
  return (
    <Notice kind="error" ref={notice} tabIndex={-1} resetKey={state}>
      <p>{message}</p>
      {issues === undefined || issues.length === 0 ? null : (
        <ul>
          {issues.map((issue, index) => (
            <li key={index}>{issue.message}</li>
          ))}
        </ul>
      )}
    </Notice>
  );
}

function ImportedSummary({
  state,
  importedAt,
}: {
  state: TutoringFormState;
  importedAt: Date | null;
}) {
  const notice = useRef<HTMLDivElement>(null);
  // The import button is gone by now; without this the focus would fall to the body.
  useEffect(() => {
    if (state.status === 'imported') notice.current?.focus();
  }, [state]);
  return (
    <Notice kind="success" ref={notice} tabIndex={-1} dismissible={false}>
      <p>
        {state.status === 'imported'
          ? formatCount(state.created, 'cartão criado', 'cartões criados')
          : `Tutoria importada${importedAt === null ? '' : ` em ${formatDay(importedAt)}`}.`}
      </p>
      <Link className="gb-tutor-link" href={REVIEW_ROUTE}>
        Ir para a revisão
      </Link>
    </Notice>
  );
}

export type TutoringFlowProps = {
  tutoring: Exclude<Tutoring, { kind: 'unavailable' }>;
  submitAction: TutoringAction;
  confirmAction: TutoringAction;
  discardAction: TutoringAction;
  confirmDiscard: boolean;
};

export function TutoringFlow({
  tutoring,
  submitAction,
  confirmAction,
  discardAction,
  confirmDiscard,
}: TutoringFlowProps) {
  const [checkState, submitCheck, checking] = useActionState(
    submitAction,
    INITIAL_TUTORING_FORM_STATE,
  );
  const [confirmState, submitConfirm, confirming] = useActionState(
    confirmAction,
    INITIAL_TUTORING_FORM_STATE,
  );
  const [discardState, submitDiscard, discarding] = useActionState(
    discardAction,
    INITIAL_TUTORING_FORM_STATE,
  );
  const [asking, setAsking] = useState(false);
  const discardButton = useRef<HTMLButtonElement>(null);
  const hydrated = useHydrated();
  const href = tutoringHref(tutoring.id);

  const header = (meta: string) => (
    <header className="gb-page-header">
      <h1 className="gb-page-header__title">Tutoria</h1>
      <p className="gb-page-header__meta">{meta}</p>
    </header>
  );
  const confirmError =
    confirmState.status === 'error' ? (
      <ErrorNotice
        state={confirmState}
        message={confirmState.message}
        issues={confirmState.issues}
      />
    ) : null;

  if (tutoring.kind === 'discarded') {
    return (
      <div className="gb-practice">
        {header(`Criada em ${formatDay(tutoring.createdAt)}`)}
        {confirmError}
        <Notice kind="info" dismissible={false}>
          <p>Esta tutoria foi descartada.</p>
          <Link className="gb-tutor-link" href={TUTOR_ROUTE}>
            Escolher outras questões
          </Link>
        </Notice>
      </div>
    );
  }

  if (tutoring.kind === 'imported' || confirmState.status === 'imported') {
    return (
      <div className="gb-practice">
        {header(`Criada em ${formatDay(tutoring.createdAt)}`)}
        {confirmError}
        <ImportedSummary
          state={confirmState}
          importedAt={tutoring.kind === 'imported' ? tutoring.importedAt : null}
        />
        {tutoring.kind === 'imported' ? <TutoringExplanation items={tutoring.items} /> : null}
        <Link className="gb-back-link" href={TUTOR_ROUTE}>
          Voltar ao tutor
        </Link>
      </div>
    );
  }

  function discard() {
    setAsking(false);
    const data = new FormData();
    data.set(TUTORING_FIELDS.requestId, tutoring.id);
    startTransition(() => submitDiscard(data));
  }

  const discardControl = confirmDiscard ? null : hydrated ? (
    <Button
      ref={discardButton}
      variant="secondary"
      loading={discarding}
      onClick={() => setAsking(true)}
    >
      Descartar
    </Button>
  ) : (
    <Link className="gb-button gb-button--secondary" href={`${href}?confirm=discard`}>
      Descartar
    </Link>
  );

  const { check } = tutoring;
  const pasted = checkState.status === 'error' ? checkState.pasted : undefined;

  return (
    <div className="gb-practice">
      {header(
        `${formatCount(tutoring.questionCount, 'questão', 'questões')} · criada em ${formatDay(tutoring.createdAt)}`,
      )}
      {discardState.status === 'error' ? (
        <ErrorNotice state={discardState} message={discardState.message} />
      ) : null}
      {confirmDiscard ? (
        <form action={submitDiscard} className="gb-form" aria-busy={discarding}>
          <Notice kind="info" dismissible={false}>
            <p>Descartar esta tutoria? {DISCARD_QUESTION}</p>
          </Notice>
          <input type="hidden" name={TUTORING_FIELDS.requestId} value={tutoring.id} />
          <div className="gb-form__actions">
            <Button type="submit" loading={discarding}>
              Descartar tutoria
            </Button>
            <Link className="gb-button gb-button--secondary" href={href}>
              Cancelar
            </Link>
          </div>
        </form>
      ) : null}
      <PageSection id="pack" title="1. Use a skill error-tutor no Claude e cole este pacote">
        <pre className="gb-tutor-pack" role="region" aria-label="Pacote para o Claude" tabIndex={0}>
          {tutoring.prompt}
        </pre>
        <CopyButton text={tutoring.prompt} />
      </PageSection>
      <PageSection id="response" title="2. Cole a resposta">
        <form action={submitCheck} className="gb-form" aria-busy={checking}>
          {checkState.status === 'error' ? (
            <ErrorNotice
              state={checkState}
              message={checkState.message}
              issues={checkState.issues}
            />
          ) : check !== null && !check.ok ? (
            <ErrorNotice
              state={checkState}
              message={TUTORING_MESSAGES.checkIssues}
              issues={check.issues}
            />
          ) : null}
          <input type="hidden" name={TUTORING_FIELDS.requestId} value={tutoring.id} />
          <TextareaField
            id="tutoring-response"
            label="Resposta do Claude"
            name={TUTORING_FIELDS.response}
            defaultValue={pasted ?? tutoring.pastedResponse ?? ''}
            rows={10}
            code
          />
          <div className="gb-form__actions">
            <Button type="submit" variant="secondary" loading={checking}>
              Conferir
            </Button>
          </div>
        </form>
      </PageSection>
      {check?.ok ? (
        <PageSection id="preview" title="3. Confira e importe">
          {confirmError}
          <TutoringPreview
            // A new response starts with every card marked again.
            key={tutoring.pastedResponse}
            requestId={tutoring.id}
            preview={check.preview}
            action={submitConfirm}
            pending={confirming}
            secondaryAction={discardControl}
          />
        </PageSection>
      ) : (
        <>
          {confirmError}
          {discardControl === null ? null : (
            <div className="gb-form__actions">{discardControl}</div>
          )}
        </>
      )}
      <ConfirmDialog
        open={asking}
        title="Descartar esta tutoria?"
        description={DISCARD_QUESTION}
        confirmLabel="Descartar tutoria"
        cancelLabel="Cancelar"
        onConfirm={discard}
        onCancel={() => {
          setAsking(false);
          discardButton.current?.focus();
        }}
      />
    </div>
  );
}
