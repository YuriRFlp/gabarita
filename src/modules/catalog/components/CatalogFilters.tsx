import Link from 'next/link';
import { Button, SelectField } from '@/shared/ui';
import {
  BRAZILIAN_STATES,
  EXAM_STATUSES,
  JUSTICE_BRANCHES,
  POSITION_LEVELS,
  type CatalogFilters as Filters,
} from '../domain';
import { BRANCH_LABELS, LEVEL_LABELS, STATUS_LABELS } from './format';

export const CATALOG_PATH = '/catalog';

export function catalogHref(filters: Filters): string {
  const params = new URLSearchParams();
  for (const key of ['branch', 'state', 'level', 'status'] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  const search = params.toString();
  return search === '' ? CATALOG_PATH : `${CATALOG_PATH}?${search}`;
}

/** GET form, so it works without JavaScript (CA-17). */
export function CatalogFilters({ filters }: { filters: Filters }) {
  return (
    // The key resets the uncontrolled fields when "Limpar filtros" changes the address.
    <form
      key={catalogHref(filters)}
      className="gb-catalog-filters"
      action={CATALOG_PATH}
      method="get"
      aria-label="Filtros do catálogo"
    >
      <SelectField
        id="catalog-branch"
        name="branch"
        label="Ramo"
        defaultValue={filters.branch ?? ''}
      >
        <option value="">Todos</option>
        {JUSTICE_BRANCHES.map((branch) => (
          <option key={branch} value={branch}>
            {BRANCH_LABELS[branch]}
          </option>
        ))}
      </SelectField>
      <SelectField id="catalog-state" name="state" label="UF" defaultValue={filters.state ?? ''}>
        <option value="">Todas</option>
        {BRAZILIAN_STATES.map((state) => (
          <option key={state} value={state}>
            {state}
          </option>
        ))}
      </SelectField>
      <SelectField id="catalog-level" name="level" label="Nível" defaultValue={filters.level ?? ''}>
        <option value="">Todos</option>
        {POSITION_LEVELS.map((level) => (
          <option key={level} value={level}>
            {LEVEL_LABELS[level]}
          </option>
        ))}
      </SelectField>
      <SelectField
        id="catalog-status"
        name="status"
        label="Situação"
        defaultValue={filters.status ?? ''}
      >
        <option value="">Todas</option>
        {EXAM_STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_LABELS[status]}
          </option>
        ))}
      </SelectField>
      <div className="gb-form__actions">
        <Button type="submit">Filtrar</Button>
        {catalogHref(filters) === CATALOG_PATH ? null : (
          <Link className="gb-button gb-button--text" href={CATALOG_PATH}>
            Limpar filtros
          </Link>
        )}
      </div>
    </form>
  );
}
