import { Option } from '@/shared/ui';
import type { QuestionFormat, QuestionOption } from '../domain';
import { RichText } from './RichText';

const TRUE_FALSE_LABELS: Record<string, string> = { C: 'Certo', E: 'Errado' };

/** "Certo"/"Errado" for a true/false letter, the letter itself otherwise. */
export function spokenAnswer(format: QuestionFormat, letter: string): string {
  return format === 'true_false' ? (TRUE_FALSE_LABELS[letter] ?? letter) : letter;
}

type Mark = { result: 'correct' | 'wrong'; status: string } | Record<string, never>;

/**
 * The options of a question, read only. With answerKey the right one is marked, and with answer the
 * wrong one the user chose; always icon and text.
 */
export function QuestionChoices({
  format,
  options,
  answerKey = null,
  answer = null,
}: {
  format: QuestionFormat;
  options: ReadonlyArray<QuestionOption> | null;
  answerKey?: string | null;
  answer?: string | null;
}) {
  const trueFalse = format === 'true_false';
  const choices = trueFalse
    ? Object.entries(TRUE_FALSE_LABELS).map(([letter, text]) => ({ letter, text }))
    : (options ?? []);
  const markOf = (letter: string): Mark => {
    if (letter === answerKey) return { result: 'correct', status: 'Gabarito' };
    if (letter === answer) return { result: 'wrong', status: 'Sua resposta' };
    return {};
  };
  return (
    <ul className="gb-question-sheet__options">
      {choices.map((choice) => (
        <li key={choice.letter}>
          <Option
            mode="review"
            letter={choice.letter}
            spokenPrefix={trueFalse ? null : undefined}
            {...markOf(choice.letter)}
          >
            <RichText source={choice.text} inOption />
          </Option>
        </li>
      ))}
    </ul>
  );
}
