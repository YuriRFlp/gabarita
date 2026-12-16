import Link from 'next/link';
import { PRACTICE_ROUTE } from '@/modules/questions/client';
import { EmptyState } from '@/shared/ui';
import { REVIEW_ROUTE } from '../actions/routes';
import type { ReviewQueue } from '../domain';
import { describeLearningWaiting, describeNewWaiting, formatCalendarDay } from './format';
import { ReviewHeading } from './ReviewHeading';

type ReviewEmptyStateProps = {
  queue: Pick<ReviewQueue, 'hasCards' | 'next' | 'newWaiting'>;
  /** The last rating emptied the queue: the focus comes here. */
  focus: boolean;
};

/** Nothing to show now (CA-31): no cards, done for today or waiting for a learning step. */
export function ReviewEmptyState({ queue, focus }: ReviewEmptyStateProps) {
  return (
    <div className="gb-review__current">
      <ReviewHeading focus={focus}>Fila de hoje</ReviewHeading>
      {!queue.hasCards ? (
        <EmptyState
          title="Você ainda não tem cartões."
          action={
            <Link className="gb-button gb-button--primary" href={PRACTICE_ROUTE}>
              Ir para a prática
            </Link>
          }
        >
          <p>Eles nascem dos erros, chutes e dúvidas da prática.</p>
        </EmptyState>
      ) : queue.next?.kind === 'learning' ? (
        <EmptyState
          title={describeLearningWaiting(queue.next.count, queue.next.at)}
          action={
            <Link className="gb-button gb-button--secondary" href={REVIEW_ROUTE}>
              Atualizar
            </Link>
          }
        >
          {queue.newWaiting > 0 ? <p>{describeNewWaiting(queue.newWaiting)}</p> : null}
        </EmptyState>
      ) : (
        <EmptyState title="Revisão de hoje concluída.">
          {queue.next === null ? null : (
            <p>Próxima revisão: {formatCalendarDay(queue.next.date)}.</p>
          )}
          {queue.newWaiting > 0 ? <p>{describeNewWaiting(queue.newWaiting)}</p> : null}
        </EmptyState>
      )}
    </div>
  );
}
