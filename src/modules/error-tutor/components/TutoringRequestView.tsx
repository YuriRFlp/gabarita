import Link from 'next/link';
import { Notice } from '@/shared/ui';
import type { Tutoring } from '../actions/get-tutoring';
import { TUTOR_ROUTE } from '../actions/routes';
import type { TutoringAction } from './SelectionForm';
import { TutoringFlow } from './TutoringFlow';

export type TutoringRequestViewProps = {
  /** A missing tutoring is the page's 404 and never gets here. */
  result: { ok: true; value: Tutoring } | { ok: false };
  submitAction: TutoringAction;
  confirmAction: TutoringAction;
  discardAction: TutoringAction;
  /** ?confirm=discard: the confirmation on the page, for when there is no JavaScript. */
  confirmDiscard: boolean;
};

function Unreadable({ kind, message }: { kind: 'error' | 'info'; message: string }) {
  return (
    <div className="gb-practice">
      <header className="gb-page-header">
        <h1 className="gb-page-header__title">Tutor de erros</h1>
      </header>
      <Notice kind={kind} dismissible={false}>
        <p>{message}</p>
        {kind === 'error' ? (
          <Link className="gb-tutor-link" href={TUTOR_ROUTE}>
            Voltar ao tutor
          </Link>
        ) : null}
      </Notice>
    </div>
  );
}

/** /questions/tutor/[requestId] (CA-13, CA-14, CA-19 to CA-21). */
export function TutoringRequestView({ result, ...rest }: TutoringRequestViewProps) {
  if (!result.ok) {
    return (
      <Unreadable kind="error" message="Não foi possível carregar a tutoria. Tente de novo." />
    );
  }
  if (result.value.kind === 'unavailable') {
    return <Unreadable kind="info" message={result.value.message} />;
  }
  // One component for every status: the card count lives in its state after importing (CA-21).
  return <TutoringFlow tutoring={result.value} {...rest} />;
}
