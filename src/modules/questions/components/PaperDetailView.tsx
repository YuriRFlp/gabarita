import Link from 'next/link';
import { Notice, PageSection, Tag } from '@/shared/ui';
import { formatDay } from '../actions/display';
import type { PaperDetail } from '../actions/get-paper-detail';
import { QUESTIONS_ROUTE } from '../actions/routes';

const AGENCY_KIND_LABELS = { court: 'Tribunal', other: 'Outro órgão' } as const;

export type PaperDetailViewProps = {
  result: { ok: true; value: PaperDetail } | { ok: false };
  retryHref: string;
};

/** /questions/papers/[paperId], read only (CA-67 as changed by Amendment 3). */
export function PaperDetailView({ result, retryHref }: PaperDetailViewProps) {
  if (!result.ok) {
    return (
      <div className="gb-practice">
        <header className="gb-page-header">
          <h1 className="gb-page-header__title">Prova</h1>
        </header>
        <Notice kind="error">
          <p>Não foi possível carregar a prova. Tente de novo em instantes.</p>
          <Link href={retryHref}>Tentar de novo</Link>
        </Notice>
      </div>
    );
  }

  const { paper, totals, questions } = result.value;
  return (
    <div className="gb-practice">
      <p>
        <Link href={QUESTIONS_ROUTE}>Voltar ao banco de questões</Link>
      </p>
      <header className="gb-page-header">
        <h1 className="gb-page-header__title">
          {paper.examBoardName} · {paper.agency} · {paper.year}
        </h1>
        <p className="gb-page-header__meta">{paper.position}</p>
      </header>
      {paper.answerKeyStatus === 'preliminary' ? (
        <Notice kind="info">
          O gabarito desta prova é preliminar: pode mudar após os recursos.
        </Notice>
      ) : null}
      <dl className="gb-paper-facts">
        <div>
          <dt>Tipo do órgão</dt>
          <dd>{AGENCY_KIND_LABELS[paper.agencyKind]}</dd>
        </div>
        <div>
          <dt>Gabarito</dt>
          <dd>{paper.answerKeyStatus === 'final' ? 'Definitivo' : 'Preliminar'}</dd>
        </div>
        <div>
          <dt>Questões</dt>
          <dd>{totals.questions}</dd>
        </div>
        <div>
          <dt>Anuladas</dt>
          <dd>{totals.annulled}</dd>
        </div>
        <div>
          <dt>Desatualizadas</dt>
          <dd>{totals.outdated}</dd>
        </div>
        <div>
          <dt>Carregada em</dt>
          <dd>{formatDay(paper.createdAt)}</dd>
        </div>
      </dl>
      <PageSection id="questions" title="Questões da prova">
        <ol className="gb-paper-questions">
          {questions.map((question) => (
            <li key={question.id} className="gb-paper-questions__item">
              <span className="gb-paper-questions__number">
                {question.number === null ? '—' : question.number}
              </span>
              <span className="gb-paper-questions__text">
                {question.excerpt}
                {question.annulled ? <Tag variant="overdue">Anulada</Tag> : null}
                {question.outdated ? (
                  <span className="gb-paper-questions__mark">
                    Desatualizada: {question.outdated.reason} · substituída por{' '}
                    {question.outdated.replacedBy} · marcada em{' '}
                    {formatDay(question.outdated.markedAt)}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      </PageSection>
    </div>
  );
}
