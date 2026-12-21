import Link from 'next/link';
import { EmptyState, Notice } from '@/shared/ui';
import { formatQuestionCount } from '../actions/display';
import type { Practice } from '../actions/get-practice';
import { practiceRoute } from '../actions/routes';
import { AnswerFeedback } from './AnswerFeedback';
import { AnswerForm, type AnswerAction } from './AnswerForm';
import { PracticeFilters } from './PracticeFilters';

export type PracticeViewProps = {
  result: { ok: true; value: Practice } | { ok: false };
  answerAction: AnswerAction;
  /** Address of the current page, for "Tentar de novo". */
  retryHref: string;
  /** Link to the error tutor in the correction; absent = no link. */
  tutorHref?: string;
};

function Header({ title, meta }: { title: string; meta?: string }) {
  return (
    <header className="gb-page-header">
      <h1 className="gb-page-header__title">{title}</h1>
      {meta === undefined ? null : <p className="gb-page-header__meta">{meta}</p>}
    </header>
  );
}

function EmptyFilter({ ways }: { ways: Extract<Practice, { kind: 'practice' }>['emptyState'] }) {
  const options = [
    { label: 'Ampliar para outros órgãos', href: ways.widenToOtherAgenciesHref },
    { label: 'Todas as bancas', href: ways.allBoardsHref },
    { label: 'Tirar o corte de ano', href: ways.removeYearCutHref },
    { label: 'Lançar resultado externo', href: ways.externalResultHref },
  ].filter((option): option is { label: string; href: string } => option.href !== null);
  return (
    <EmptyState
      title="Nenhuma questão para este filtro"
      action={
        options.length === 0 ? undefined : (
          <div className="gb-empty-state__actions">
            {options.map((option) => (
              <Link
                key={option.label}
                className="gb-button gb-button--secondary"
                href={option.href}
              >
                {option.label}
              </Link>
            ))}
          </div>
        )
      }
    >
      <p>Não há questões elegíveis deste assunto com este filtro. Troque o assunto ou o filtro.</p>
    </EmptyState>
  );
}

/** /questions/practice (CA-33 to CA-39): topic choice, question or correction. */
export function PracticeView({ result, answerAction, retryHref, tutorHref }: PracticeViewProps) {
  if (!result.ok) {
    return (
      <>
        <Header title="Prática" />
        <Notice kind="error">
          <p>Não foi possível carregar a prática. Tente de novo em instantes.</p>
          <Link href={retryHref}>Tentar de novo</Link>
        </Notice>
      </>
    );
  }

  const practice = result.value;
  const warnings = practice.warnings.map((warning) => (
    <Notice key={warning} kind="info">
      {warning}
    </Notice>
  ));

  if (practice.kind === 'choose_topic') {
    const withQuestions = practice.topics.filter((topic) => topic.eligibleCount > 0);
    return (
      <div className="gb-practice">
        <Header title="Prática" />
        {warnings}
        {withQuestions.length === 0 ? (
          <EmptyState title="O banco ainda não tem questões para a prática" />
        ) : (
          <>
            <p>Escolha o assunto. A ordem é a da prioridade no mapa do edital.</p>
            <ul className="gb-practice-topics">
              {withQuestions.map((topic) => (
                <li key={topic.id}>
                  <Link href={practiceRoute({ topicId: topic.id })}>{topic.name}</Link>
                  <span>{formatQuestionCount(topic.eligibleCount)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  }

  const { counts, feedback, question } = practice;
  return (
    <div className="gb-practice">
      <Header
        title={practice.topic.name}
        meta={`${formatQuestionCount(counts.inFilter)} no filtro · ${counts.neverAnswered} nunca ${counts.neverAnswered === 1 ? 'respondida' : 'respondidas'}`}
      />
      {warnings}
      <PracticeFilters practice={practice} />
      {feedback !== null ? (
        <AnswerFeedback
          key={feedback.answerId}
          feedback={feedback}
          nextHref={practice.nextHref}
          tutorHref={tutorHref}
        />
      ) : question !== null ? (
        <AnswerForm
          key={question.id}
          question={question}
          filter={practice.urlFilter}
          shownAt={practice.shownAt}
          action={answerAction}
        />
      ) : (
        <EmptyFilter ways={practice.emptyState} />
      )}
    </div>
  );
}
