import Link from 'next/link';
import { formatDay } from '../actions/display';
import type { QuestionBank } from '../actions/get-question-bank';

const AGENCY_KIND_LABELS = { court: 'Tribunal', other: 'Outro órgão' } as const;

export type PaperListProps = { papers: QuestionBank['papers'] };

/** Papers loaded into the bank, newest first (CA-42, CA-64). */
export function PaperList({ papers }: PaperListProps) {
  return (
    <div className="gb-papers" role="region" aria-label="Tabela de provas" tabIndex={0}>
      <table className="gb-papers__table">
        <thead>
          <tr>
            <th scope="col">Banca</th>
            <th scope="col">Órgão</th>
            <th scope="col">Tipo</th>
            <th scope="col">Ano</th>
            <th scope="col">Cargo</th>
            <th scope="col">Questões</th>
            <th scope="col">Anuladas</th>
            <th scope="col">Desatualizadas</th>
            <th scope="col">Carregada em</th>
          </tr>
        </thead>
        <tbody>
          {papers.map((paper) => (
            <tr key={paper.id}>
              <td>{paper.examBoardName}</td>
              <th scope="row">
                <Link href={paper.href}>{paper.agency}</Link>
              </th>
              <td>{AGENCY_KIND_LABELS[paper.agencyKind]}</td>
              <td>{paper.year}</td>
              <td>{paper.position}</td>
              <td>{paper.questionCount}</td>
              <td>{paper.annulledCount}</td>
              <td>{paper.outdatedCount}</td>
              <td>{formatDay(paper.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
