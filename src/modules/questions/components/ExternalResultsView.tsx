import Link from 'next/link';
import { EmptyState, Notice, PageSection } from '@/shared/ui';
import type { ExternalResults } from '../actions/get-external-results';
import { DeleteExternalResult } from './DeleteExternalResult';
import { ExternalResultForm, type ExternalResultAction } from './ExternalResultForm';
import { ExternalResultList } from './ExternalResultList';
import { VolumeSummary } from './VolumeSummary';

export type ExternalResultsViewProps = {
  result: { ok: true; value: ExternalResults } | { ok: false };
  recordAction: ExternalResultAction;
  deleteAction: ExternalResultAction;
  /** Address of the current page, for "Tentar de novo". */
  retryHref: string;
};

/** /questions/external (CA-55, CA-58 to CA-60). */
export function ExternalResultsView({
  result,
  recordAction,
  deleteAction,
  retryHref,
}: ExternalResultsViewProps) {
  return (
    <div className="gb-practice">
      <header className="gb-page-header">
        <h1 className="gb-page-header__title">Resultados externos</h1>
      </header>
      <p className="gb-practice-hint">
        Lance aqui o resultado de questões resolvidas em outras plataformas. Só o resultado: não
        copie enunciados.
      </p>
      {result.ok ? (
        <Loaded value={result.value} recordAction={recordAction} deleteAction={deleteAction} />
      ) : (
        <Notice kind="error">
          <p>Não foi possível carregar os resultados externos. Tente de novo em instantes.</p>
          <Link href={retryHref}>Tentar de novo</Link>
        </Notice>
      )}
    </div>
  );
}

function Loaded({
  value,
  recordAction,
  deleteAction,
}: {
  value: ExternalResults;
  recordAction: ExternalResultAction;
  deleteAction: ExternalResultAction;
}) {
  return (
    <>
      {value.notice === null ? null : (
        <Notice kind="success" resetKey={value.notice}>
          {value.notice}
        </Notice>
      )}
      {value.confirmNotFound ? <Notice kind="error">Lançamento não encontrado</Notice> : null}
      <VolumeSummary volume={value.volume} />
      {value.confirmDelete === null ? null : (
        <DeleteExternalResult entry={value.confirmDelete} action={deleteAction} />
      )}
      <PageSection id="launch" title="Lançar resultado">
        <ExternalResultForm
          topics={value.topics}
          examBoards={value.examBoards}
          platforms={value.platforms}
          defaults={value.defaults}
          action={recordAction}
        />
      </PageSection>
      <PageSection id="recent" title="Lançamentos recentes">
        {value.results.length === 0 ? (
          <EmptyState title="Nenhum resultado externo lançado">
            <p>Os lançamentos aparecem aqui, dos mais novos para os mais antigos.</p>
          </EmptyState>
        ) : (
          <ExternalResultList results={value.results} />
        )}
      </PageSection>
    </>
  );
}
