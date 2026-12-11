import type { ReactNode } from 'react';
import type { PracticeQuestion } from '../actions/get-practice';
import { RichText } from './RichText';

const FORMAT_LABELS = {
  multiple_choice: 'Múltipla escolha',
  true_false: 'Certo ou Errado',
} as const;

export function stemId(question: Pick<PracticeQuestion, 'id'>): string {
  return `question-${question.id}`;
}

/** Origin, supporting text and statement of a question, followed by what the screen adds. */
export function QuestionSheet({
  question,
  children,
}: {
  question: PracticeQuestion;
  children: ReactNode;
}) {
  return (
    <div className="gb-question-sheet">
      <p className="gb-question-sheet__origin">
        <span className="gb-question-sheet__origin-text">
          {question.originLabel} · {FORMAT_LABELS[question.format]}
        </span>
      </p>
      {question.baseText === null ? null : (
        <div className="gb-question-sheet__support">
          <RichText source={question.baseText} />
        </div>
      )}
      <div className="gb-question-sheet__stem" id={stemId(question)}>
        <RichText source={question.statement} />
      </div>
      {children}
    </div>
  );
}
