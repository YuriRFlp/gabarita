import type { ReviewQueue } from '../domain';
import { describeNewWaiting } from './format';

/** "Aprendendo N · Para revisar N · Novos N" and the new cards left for the next days. */
export function ReviewQueueSummary({
  counts,
  newWaiting,
}: Pick<ReviewQueue, 'counts' | 'newWaiting'>) {
  return (
    <div className="gb-review__counts">
      <p className="gb-page-header__meta">
        Aprendendo {counts.learning} · Para revisar {counts.review} · Novos {counts.new}
      </p>
      {newWaiting > 0 ? (
        <p className="gb-page-header__meta">{describeNewWaiting(newWaiting)}</p>
      ) : null}
    </div>
  );
}
