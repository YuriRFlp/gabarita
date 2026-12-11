import type { QuestionBank } from '../actions/get-question-bank';
import { formatQuestionCount } from '../actions/display';

export const MAX_GAPS_SHOWN = 10;

export type CoverageGapsProps = {
  gaps: QuestionBank['coverage']['gaps'];
  coverageTarget: number;
};

/** The first gaps by board priority (CA-41); the app has no import or generate actions. */
export function CoverageGaps({ gaps, coverageTarget }: CoverageGapsProps) {
  if (gaps.length === 0) {
    return <p className="gb-practice-hint">Nenhuma lacuna: todos os pares chegam à meta.</p>;
  }
  return (
    <ul className="gb-coverage-gaps" aria-label="Lacunas prioritárias">
      {gaps.slice(0, MAX_GAPS_SHOWN).map((gap) => (
        <li key={`${gap.topicId}:${gap.examBoardId}`} className="gb-coverage-gaps__item">
          <span>
            <strong>{gap.topicName}</strong> · {gap.examBoardName}
          </span>
          <span>
            {formatQuestionCount(gap.courts)} de {coverageTarget}
          </span>
        </li>
      ))}
    </ul>
  );
}
