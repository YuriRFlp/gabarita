import Link from 'next/link';
import { EmptyState, Notice, PageSection } from '@/shared/ui';
import { formatQuestionCount } from '../actions/display';
import type { QuestionBank } from '../actions/get-question-bank';
import {
  EXPORT_ROUTE,
  PRACTICE_ROUTE,
  QUESTIONS_ROUTE,
  externalResultsRoute,
} from '../actions/routes';
import { CoverageGaps } from './CoverageGaps';
import { CoverageTable } from './CoverageTable';
import { PaperList } from './PaperList';
import { VolumeSummary } from './VolumeSummary';

export type QuestionBankViewProps = {
  result: { ok: true; value: QuestionBank } | { ok: false };
  /** "Tutor de erros"; absent when the tutor is not available (SPEC-018 CA-13). */
  tutorHref?: string;
};

function Header({ meta }: { meta?: string }) {
  return (
    <header className="gb-page-header">
      <h1 className="gb-page-header__title">Banco de questões</h1>
      {meta === undefined ? null : <p className="gb-page-header__meta">{meta}</p>}
    </header>
  );
}

/** /questions (CA-40 to CA-42, CA-58, CA-64). */
export function QuestionBankView({ result, tutorHref }: QuestionBankViewProps) {
  if (!result.ok) {
    return (
      <div className="gb-practice">
        <Header />
        <Notice kind="error">
          <p>Não foi possível carregar o banco de questões. Tente de novo em instantes.</p>
          <Link href={QUESTIONS_ROUTE}>Tentar de novo</Link>
        </Notice>
      </div>
    );
  }

  const bank = result.value;
  if (bank.totals.storedQuestions === 0) {
    return (
      <div className="gb-practice">
        <Header />
        <EmptyState title="O banco ainda está vazio">
          <p>As provas são carregadas pelo script de carga.</p>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="gb-practice">
      <Header
        meta={`${formatQuestionCount(bank.totals.eligibleQuestions)} · ${bank.totals.papers} ${bank.totals.papers === 1 ? 'prova' : 'provas'}`}
      />
      <div className="gb-form__actions">
        <Link className="gb-button gb-button--primary" href={PRACTICE_ROUTE}>
          Praticar
        </Link>
        {tutorHref === undefined ? null : (
          <Link className="gb-button gb-button--secondary" href={tutorHref}>
            Tutor de erros
          </Link>
        )}
        <Link className="gb-button gb-button--secondary" href={externalResultsRoute()}>
          Lançar resultado externo
        </Link>
        <a className="gb-button gb-button--secondary" href={EXPORT_ROUTE} download>
          Exportar
        </a>
      </div>
      {bank.warning === null ? null : <Notice kind="info">{bank.warning}</Notice>}
      <VolumeSummary volume={bank.volume} />
      <PageSection
        id="coverage"
        title="Cobertura"
        description={`Questões elegíveis por assunto e banca. Abaixo de ${bank.coverageTarget} num par com prioridade é lacuna.`}
      >
        {bank.coverage.examBoards.length === 0 ? (
          <p className="gb-practice-hint">
            Sem concurso ativo com peso: a cobertura aparece quando houver.
          </p>
        ) : (
          <>
            <h3 className="gb-practice-subtitle">Lacunas prioritárias</h3>
            <CoverageGaps gaps={bank.coverage.gaps} coverageTarget={bank.coverageTarget} />
            <CoverageTable coverage={bank.coverage} coverageTarget={bank.coverageTarget} />
          </>
        )}
      </PageSection>
      <PageSection id="papers" title="Provas carregadas">
        <PaperList papers={bank.papers} />
      </PageSection>
    </div>
  );
}
