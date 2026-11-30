import { Check, X } from 'lucide-react';
import type { InputHTMLAttributes, ReactNode } from 'react';

type CommonProps = {
  /** Drawn in the bubble: "A" to "E", or "C"/"E" for Certo/Errado. */
  letter: string;
  children: ReactNode;
  /**
   * Read before the text, since the bubble is hidden from screen readers. Defaults to
   * "Alternativa X: "; pass null when the text already says it all ("Certo", "Errado").
   */
  spokenPrefix?: string | null;
};

type ChoiceProps = CommonProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children' | 'className'> & {
    mode?: undefined;
  };

type ReviewResult =
  { result: 'correct' | 'wrong'; status: string } | { result?: undefined; status?: undefined };

type ReviewProps = CommonProps & { mode: 'review' } & ReviewResult;

export type OptionProps = ChoiceProps | ReviewProps;

function OptionContent({ letter, spokenPrefix, children }: CommonProps) {
  const prefix = spokenPrefix === undefined ? `Alternativa ${letter}: ` : spokenPrefix;
  return (
    <>
      <span className="gb-bubble gb-option__letter" aria-hidden="true">
        {letter}
      </span>
      <span className="gb-option__text">
        {prefix === null ? null : <span className="gb-visually-hidden">{prefix}</span>}
        {children}
      </span>
    </>
  );
}

/**
 * An answer option. By default it is a native radio (put the options of one question in a
 * fieldset with a legend and give them the same name). In "review" mode it is static and shows
 * the correction with icon and text.
 */
export function Option(props: OptionProps) {
  if (props.mode === 'review') {
    const { letter, spokenPrefix, children, result, status } = props;
    const Icon = result === 'correct' ? Check : X;
    const classes = ['gb-option', 'gb-option--static', result && `gb-option--${result}`]
      .filter(Boolean)
      .join(' ');
    return (
      <div className={classes}>
        <OptionContent letter={letter} spokenPrefix={spokenPrefix}>
          {children}
        </OptionContent>
        {result === undefined ? null : (
          <span className="gb-option__status">
            <Icon aria-hidden="true" strokeWidth={2} />
            {status}
          </span>
        )}
      </div>
    );
  }

  const { letter, spokenPrefix, children, ...input } = props;
  return (
    <label className={input.checked ? 'gb-option gb-option--selected' : 'gb-option'}>
      <input {...input} type="radio" className="gb-visually-hidden" />
      <OptionContent letter={letter} spokenPrefix={spokenPrefix}>
        {children}
      </OptionContent>
    </label>
  );
}
