import Link from 'next/link';
import { formatIsoDate } from '../actions/display';
import type { ExternalResultEntry } from '../actions/get-external-results';
import { EXTERNAL_RESULTS_ROUTE } from '../actions/routes';

export type ExternalResultListProps = { results: ReadonlyArray<ExternalResultEntry> };

/** The most recent results; the table scrolls inside its own focusable region on narrow screens. */
export function ExternalResultList({ results }: ExternalResultListProps) {
  return (
    <div className="gb-external-list" role="region" aria-label="Tabela de lançamentos" tabIndex={0}>
      <table className="gb-external-list__table">
        <thead>
          <tr>
            <th scope="col">Data</th>
            <th scope="col">Assunto</th>
            <th scope="col">Banca</th>
            <th scope="col">Plataforma</th>
            <th scope="col">Questões</th>
            <th scope="col">Acertos</th>
            <th scope="col">Firmes</th>
            <th scope="col">
              <span className="gb-visually-hidden">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {results.map((result) => (
            <tr key={result.id}>
              <td>{formatIsoDate(result.answeredOn)}</td>
              <th scope="row">{result.topicName}</th>
              <td>{result.examBoardName ?? '—'}</td>
              <td>{result.platform ?? '—'}</td>
              <td>{result.questionCount}</td>
              <td>{result.correctCount}</td>
              <td>{result.firmCorrect}</td>
              <td>
                <Link
                  href={`${EXTERNAL_RESULTS_ROUTE}?confirm=delete&id=${result.id}`}
                  aria-label={`Excluir lançamento de ${formatIsoDate(result.answeredOn)}, ${result.topicName}`}
                >
                  Excluir
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
