import Link from 'next/link';
import { EmptyState, Notice, Tag } from '@/shared/ui';
import { formatCalendarDay, plural } from '@/shared/utils/format';
import type { CatalogListing } from '../actions/get-catalog';
import {
  JUSTICE_BRANCHES,
  highlightedExam,
  type CatalogCourtEntry,
  type CatalogFilters as Filters,
} from '../domain';
import { CATALOG_PATH, CatalogFilters, catalogHref } from './CatalogFilters';
import { ExamStatusTag } from './ExamStatusTag';
import { BRANCH_LABELS } from './format';
import type { LoadOutcome } from './load-outcome';

function CourtCard({
  entry: { court, exams, positions },
  filters,
}: {
  entry: CatalogCourtEntry;
  filters: Filters;
}) {
  const exam = highlightedExam(exams, filters);
  return (
    <article className="gb-court-card">
      <h3 className="gb-court-card__name">
        <Link href={`${CATALOG_PATH}/${court.id}`}>
          <strong>{court.acronym}</strong> <span>{court.name}</span>
        </Link>
      </h3>
      <p className="gb-court-card__meta">
        <span>{court.seatState}</span>
        {exam ? (
          <>
            <ExamStatusTag status={exam.status} year={exam.year} />
            <span>
              {plural(
                positions.filter((position) => position.examId === exam.id).length,
                'cargo',
                'cargos',
              )}
            </span>
          </>
        ) : (
          <>
            <Tag>Sem edital de TI conhecido</Tag>
            <span>Conferido em {formatCalendarDay(court.verifiedAt)}</span>
          </>
        )}
      </p>
    </article>
  );
}

export type CatalogViewProps = { result: LoadOutcome<CatalogListing>; filters: Filters };

export function CatalogView({ result, filters }: CatalogViewProps) {
  if (!result.ok) {
    return (
      <>
        <header className="gb-page-header">
          <h1 className="gb-page-header__title">Catálogo</h1>
        </header>
        <Notice kind="error">
          <p>Não foi possível carregar o catálogo. Tente de novo em instantes.</p>
          <Link href={catalogHref(filters)}>Tentar de novo</Link>
        </Notice>
      </>
    );
  }

  const { entries, totals } = result.value;
  const groups = JUSTICE_BRANCHES.map((branch) => ({
    branch,
    entries: entries.filter(({ court }) => court.branch === branch),
  })).filter((group) => group.entries.length > 0);

  return (
    <>
      <header className="gb-page-header">
        <h1 className="gb-page-header__title">Catálogo</h1>
        <p className="gb-page-header__meta">
          {plural(totals.courts, 'tribunal', 'tribunais')} ·{' '}
          {plural(totals.exams, 'concurso', 'concursos')} ·{' '}
          {plural(totals.positions, 'cargo', 'cargos')}
        </p>
      </header>
      {totals.courts === 0 ? (
        <EmptyState title="O catálogo ainda não foi carregado." />
      ) : (
        <div className="gb-catalog">
          <CatalogFilters filters={filters} />
          <p aria-live="polite" className="gb-catalog__count">
            Mostrando {entries.length} de {plural(totals.courts, 'tribunal', 'tribunais')}
          </p>
          {groups.length === 0 ? (
            <EmptyState
              title="Nenhum tribunal com esses filtros."
              action={
                <Link className="gb-button gb-button--secondary" href={CATALOG_PATH}>
                  Limpar filtros
                </Link>
              }
            />
          ) : (
            groups.map((group) => (
              <section
                key={group.branch}
                className="gb-catalog__branch"
                aria-labelledby={`branch-${group.branch}`}
              >
                <h2 id={`branch-${group.branch}`} className="gb-catalog__branch-title">
                  {BRANCH_LABELS[group.branch]}
                </h2>
                {group.entries.map((entry) => (
                  <CourtCard key={entry.court.id} entry={entry} filters={filters} />
                ))}
              </section>
            ))
          )}
        </div>
      )}
    </>
  );
}
