import { ArrowLeft, ExternalLink as ExternalLinkIcon } from 'lucide-react';
import Link from 'next/link';
import { EmptyState, Notice, Tag } from '@/shared/ui';
import { formatCalendarDay } from '@/shared/utils/format';
import type { CatalogExam, CourtDetail, ExamPositionWithProgram } from '../domain';
import { CATALOG_PATH } from './CatalogFilters';
import { ExamStatusTag } from './ExamStatusTag';
import {
  BRANCH_LABELS,
  LEVEL_LABELS,
  SPHERE_LABELS,
  examTitle,
  formatExamDay,
  formatProgram,
  formatRegion,
  formatSalary,
} from './format';
import type { LoadOutcome } from './load-outcome';

function BackLink() {
  return (
    <Link href={CATALOG_PATH} className="gb-back-link">
      <ArrowLeft aria-hidden="true" strokeWidth={2} />
      Catálogo
    </Link>
  );
}

function ExternalLink({ href, children }: { href: string; children: string }) {
  return (
    <a className="gb-external-link" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <ExternalLinkIcon aria-hidden="true" strokeWidth={2} />{' '}
      <span className="gb-visually-hidden">(abre em nova aba)</span>
    </a>
  );
}

const COLUMNS: ReadonlyArray<{
  label: string;
  value: (item: ExamPositionWithProgram) => string;
}> = [
  { label: 'Nível', value: ({ position }) => LEVEL_LABELS[position.level] },
  { label: 'Especialidade', value: ({ position }) => position.specialty },
  { label: 'Remuneração', value: ({ initialSalary }) => formatSalary(initialSalary) },
  { label: 'Prova', value: formatExamDay },
  { label: 'Programa', value: ({ program }) => formatProgram(program) },
];

/** Roles are explicit because the mobile CSS changes `display`, which makes some browsers drop the table semantics. */
function PositionTable({
  caption,
  positions,
}: {
  caption: string;
  positions: ReadonlyArray<ExamPositionWithProgram>;
}) {
  return (
    <table className="gb-position-table" role="table">
      <caption className="gb-visually-hidden">{caption}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            Cargo no edital
          </th>
          {COLUMNS.map(({ label }) => (
            <th key={label} scope="col" role="columnheader">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {positions.map((item) => (
          <tr key={item.id} role="row">
            <th scope="row" role="rowheader">
              {item.noticeTitle}
            </th>
            {COLUMNS.map(({ label, value }) => (
              <td key={label} role="cell" data-label={label}>
                {value(item)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ExamSection({
  exam,
  positions,
}: {
  exam: CatalogExam;
  positions: ReadonlyArray<ExamPositionWithProgram>;
}) {
  const titleId = `exam-${exam.id}`;
  const title = examTitle(exam);
  return (
    <section className="gb-catalog-exam" aria-labelledby={titleId}>
      <div className="gb-catalog-exam__header">
        <h2 id={titleId} className="gb-catalog-exam__title">
          {title}
        </h2>
        <ExamStatusTag status={exam.status} />
      </div>
      <p className="gb-catalog-exam__meta">
        <span>{exam.examBoardName ?? 'Banca a definir'}</span>
        {exam.noticeUrl === null ? null : <ExternalLink href={exam.noticeUrl}>Edital</ExternalLink>}
        <ExternalLink href={exam.sourceUrl}>Fonte</ExternalLink>
        <span>Conferido em {formatCalendarDay(exam.verifiedAt)}</span>
      </p>
      {positions.length === 0 ? (
        <p>Nenhum cargo de TI registrado neste concurso.</p>
      ) : (
        <PositionTable caption={`Cargos: ${title}`} positions={positions} />
      )}
    </section>
  );
}

export type CourtDetailViewProps = {
  result: LoadOutcome<CourtDetail>;
  /** Address of the current page, for "Tentar de novo". */
  retryHref: string;
};

export function CourtDetailView({ result, retryHref }: CourtDetailViewProps) {
  if (!result.ok) {
    return (
      <>
        <BackLink />
        <header className="gb-page-header">
          <h1 className="gb-page-header__title">Catálogo</h1>
        </header>
        <Notice kind="error">
          <p>Não foi possível carregar o catálogo. Tente de novo em instantes.</p>
          <Link href={retryHref}>Tentar de novo</Link>
        </Notice>
      </>
    );
  }

  const { court, exams, positions } = result.value;
  return (
    <>
      <BackLink />
      <header className="gb-page-header">
        <h1 className="gb-page-header__title">{court.name}</h1>
        <p className="gb-topic-detail__tags">
          <Tag>{SPHERE_LABELS[court.sphere]}</Tag>
          <Tag>{BRANCH_LABELS[court.branch]}</Tag>
        </p>
      </header>
      <div className="gb-catalog">
        <dl className="gb-court-facts">
          <div>
            <dt>Sigla</dt>
            <dd>{court.acronym}</dd>
          </div>
          <div>
            <dt>Região</dt>
            <dd>{formatRegion(court)}</dd>
          </div>
          <div>
            <dt>Sede</dt>
            <dd>
              {court.seatCity}/{court.seatState}
            </dd>
          </div>
          <div>
            <dt>UFs abrangidas</dt>
            <dd>{court.national ? 'Todo o país' : court.states.join(', ')}</dd>
          </div>
        </dl>
        {exams.length === 0 ? (
          <EmptyState
            title={`Não encontramos edital de TI deste tribunal até ${formatCalendarDay(court.verifiedAt)}.`}
          />
        ) : (
          exams.map((exam) => (
            <ExamSection
              key={exam.id}
              exam={exam}
              positions={positions.filter((position) => position.examId === exam.id)}
            />
          ))
        )}
      </div>
    </>
  );
}
