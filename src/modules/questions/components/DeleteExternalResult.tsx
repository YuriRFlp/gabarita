'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef } from 'react';
import { Button, Notice, PageSection } from '@/shared/ui';
import { formatIsoDate, formatQuestionCount } from '../actions/display';
import { INITIAL_FORM_STATE } from '../actions/form-state';
import type { ExternalResultEntry } from '../actions/get-external-results';
import { EXTERNAL_RESULTS_ROUTE } from '../actions/routes';
import type { ExternalResultAction } from './ExternalResultForm';

export type DeleteExternalResultProps = {
  entry: ExternalResultEntry;
  action: ExternalResultAction;
};

/** Confirmation on the page itself (CA-60); works without JavaScript. */
export function DeleteExternalResult({ entry, action }: DeleteExternalResultProps) {
  const [state, submit, pending] = useActionState(action, INITIAL_FORM_STATE);
  const notice = useRef<HTMLDivElement>(null);
  const failed = state.status === 'error';

  // Opening the confirmation moves the focus to it; a failed delete moves it to the error.
  useEffect(() => {
    notice.current?.focus();
  }, [state]);

  return (
    <PageSection id="delete" title="Excluir lançamento">
      <form action={submit} className="gb-form" aria-busy={pending}>
        <Notice
          kind={failed ? 'error' : 'info'}
          ref={notice}
          tabIndex={-1}
          dismissible={false}
          resetKey={state}
        >
          {failed
            ? state.message
            : `Excluir o lançamento de ${formatIsoDate(entry.answeredOn)}: ${formatQuestionCount(entry.questionCount)} de ${entry.topicName}? O domínio do assunto será recalculado.`}
        </Notice>
        <input type="hidden" name="id" value={entry.id} />
        <div className="gb-form__actions">
          <Button type="submit" disabled={pending}>
            Excluir lançamento
          </Button>
          <Link className="gb-button gb-button--secondary" href={EXTERNAL_RESULTS_ROUTE}>
            Cancelar
          </Link>
        </div>
      </form>
    </PageSection>
  );
}
