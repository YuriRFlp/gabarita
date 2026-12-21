import Link from 'next/link';
import { Notice, PageSection } from '@/shared/ui';
import { formatCount, formatDay, formatDayTime } from '../actions/display';
import type { TutoringSelection as Selection } from '../actions/get-tutoring-selection';
import { TUTORING_MESSAGES } from '../actions/form-state';
import { TUTOR_ROUTE } from '../actions/routes';
import { SelectionForm, type TutoringAction } from './SelectionForm';

export type TutoringSelectionProps = {
  result: { ok: true; value: Selection } | { ok: false };
  startAction: TutoringAction;
};

function Header() {
  return (
    <header className="gb-page-header">
      <h1 className="gb-page-header__title">Tutor de erros</h1>
    </header>
  );
}

/** /questions/tutor (CA-13, CA-22, CA-23). */
export function TutoringSelection({ result, startAction }: TutoringSelectionProps) {
  if (!result.ok) {
    return (
      <div className="gb-practice">
        <Header />
        <Notice kind="error">
          <p>{TUTORING_MESSAGES.loadFailed}</p>
          <Link className="gb-tutor-link" href={TUTOR_ROUTE}>
            Tentar de novo
          </Link>
        </Notice>
      </div>
    );
  }

  const selection = result.value;
  if (selection.kind === 'unavailable') {
    return (
      <div className="gb-practice">
        <Header />
        <Notice kind="info" dismissible={false}>
          {selection.message}
        </Notice>
      </div>
    );
  }

  const { explained, openRequests, imported } = selection;
  return (
    <div className="gb-practice">
      <Header />
      {explained === null ? null : (
        <Notice kind="info">
          <p>Esta questão já foi explicada em {formatDay(explained.importedAt)}.</p>
          <Link className="gb-tutor-link" href={explained.href}>
            Ver a tutoria
          </Link>
        </Notice>
      )}
      <PageSection id="choose" title="Escolher questões">
        <SelectionForm
          candidates={selection.candidates}
          maxQuestions={selection.maxQuestions}
          action={startAction}
        />
      </PageSection>
      {openRequests.length === 0 ? null : (
        <PageSection id="open-packs" title="Pacotes em aberto">
          <ul className="gb-tutor-list">
            {openRequests.map((request) => (
              <li key={request.id}>
                <Link className="gb-tutor-link" href={request.href}>
                  Pacote de {formatDayTime(request.createdAt)}
                </Link>
              </li>
            ))}
          </ul>
        </PageSection>
      )}
      {imported.length === 0 ? null : (
        <PageSection id="imported" title="Tutorias importadas">
          <ul className="gb-tutor-list">
            {imported.map((request) => (
              <li key={request.id}>
                <Link className="gb-tutor-link" href={request.href}>
                  Tutoria de {formatDayTime(request.importedAt)}
                </Link>
                <p className="gb-tutor-meta">
                  {formatCount(request.questionCount, 'questão', 'questões')}
                </p>
              </li>
            ))}
          </ul>
        </PageSection>
      )}
    </div>
  );
}
