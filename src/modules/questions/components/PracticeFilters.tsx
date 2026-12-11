import { ChevronDown, Funnel } from 'lucide-react';
import Link from 'next/link';
import { Button, CheckboxField, FilterGroup, SelectField } from '@/shared/ui';
import type { Practice } from '../actions/get-practice';
import { PRACTICE_ROUTE, practiceRoute } from '../actions/routes';
import { calendarYear, type PracticeLayer } from '../domain';

const LAYER_LABELS: Record<PracticeLayer, string> = {
  courts: 'Tribunais',
  all_agencies: 'Tribunais e outros órgãos',
};

const YEAR_CHOICES = 8;

export type PracticeFiltersProps = {
  practice: Extract<Practice, { kind: 'practice' }>;
};

/** GET form (works without JavaScript, CA-39); the layer is a pair of links. */
export function PracticeFilters({ practice }: PracticeFiltersProps) {
  const { filter, urlFilter, examBoards, topics, topic, shownAt } = practice;
  const currentYear = calendarYear(new Date(shownAt));
  const years = Array.from({ length: YEAR_CHOICES }, (_, index) => currentYear - index);
  if (filter.sinceYear !== null && !years.includes(filter.sinceYear)) years.push(filter.sinceYear);
  const selected = examBoards.filter((board) => board.selected);
  const summary = [
    selected.length === examBoards.length
      ? 'Todas as bancas'
      : selected.map((board) => board.name).join(', '),
    LAYER_LABELS[filter.layer],
    filter.sinceYear === null ? 'ano padrão' : `desde ${filter.sinceYear}`,
  ].join(' · ');

  return (
    <details className="gb-practice-filters">
      <summary>
        <Funnel aria-hidden="true" strokeWidth={2} />
        <span>Filtros</span>
        <span className="gb-practice-filters__current">{summary}</span>
        <ChevronDown aria-hidden="true" strokeWidth={2} className="gb-practice-filters__chevron" />
      </summary>
      {/* The key resets the uncontrolled fields when a link changes the filter. */}
      <form
        key={practiceRoute(urlFilter)}
        className="gb-practice-filters__body"
        action={PRACTICE_ROUTE}
        method="get"
      >
        <input type="hidden" name="layer" value={filter.layer} />
        <SelectField id="practice-topic" name="topic" label="Assunto" defaultValue={topic.id}>
          {topics.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.name}
            </option>
          ))}
        </SelectField>
        <fieldset>
          <legend className="gb-practice-filters__legend">Bancas</legend>
          <div className="gb-practice-filters__boards">
            {examBoards.map((board) => (
              <CheckboxField
                key={board.id}
                id={`board-${board.id}`}
                name="board"
                value={board.id}
                label={board.name}
                defaultChecked={board.selected}
              />
            ))}
          </div>
        </fieldset>
        <FilterGroup
          label="Camada"
          options={(['courts', 'all_agencies'] as const).map((layer) => ({
            label: LAYER_LABELS[layer],
            href: practiceRoute({ ...urlFilter, layer }),
            current: filter.layer === layer,
          }))}
        />
        {practice.courtOnlyNotice ? (
          <p className="gb-practice-filters__note">
            Este assunto é próprio dos tribunais; outros órgãos não entram.
          </p>
        ) : null}
        <SelectField
          id="practice-since"
          name="since"
          label="Desde o ano"
          defaultValue={filter.sinceYear ?? ''}
        >
          <option value="">Padrão do assunto</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </SelectField>
        <p className="gb-practice-filters__note">
          {practice.effectiveSinceYear === null
            ? 'Sem escolha, não há corte de ano neste assunto.'
            : `Valendo agora: questões desde ${practice.effectiveSinceYear}.`}
        </p>
        <div className="gb-form__actions">
          <Button type="submit">Aplicar filtros</Button>
          <Link className="gb-button gb-button--text" href={practiceRoute({ topicId: topic.id })}>
            Voltar ao padrão
          </Link>
        </div>
      </form>
    </details>
  );
}
