import type { QuestionBank } from '../actions/get-question-bank';

export type CoverageTableProps = {
  coverage: QuestionBank['coverage'];
  coverageTarget: number;
};

/** Topic × board; courts count first, "+N" is the extra from other agencies (CA-40). */
export function CoverageTable({ coverage, coverageTarget }: CoverageTableProps) {
  return (
    <div
      className="gb-coverage"
      role="region"
      aria-label="Tabela de cobertura por assunto e banca"
      tabIndex={0}
    >
      <table className="gb-coverage__table">
        <caption className="gb-visually-hidden">
          Questões elegíveis por assunto e banca; abaixo da meta de {coverageTarget} é lacuna
        </caption>
        <thead>
          <tr>
            <th scope="col">Assunto</th>
            {coverage.examBoards.map((board) => (
              <th key={board.id} scope="col">
                {board.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {coverage.rows.map((row) => (
            <tr key={row.topicId}>
              <th scope="row">{row.topicName}</th>
              {row.cells.map((cell) => (
                <td
                  key={cell.examBoardId}
                  className={cell.gap ? 'gb-coverage__cell--gap' : undefined}
                >
                  {cell.courts}
                  {cell.otherAgencies > 0 ? (
                    <span className="gb-coverage__extra">+{cell.otherAgencies}</span>
                  ) : null}
                  {cell.gap ? <span className="gb-visually-hidden"> abaixo da meta</span> : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
