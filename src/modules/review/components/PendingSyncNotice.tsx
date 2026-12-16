'use client';

import { Button, Notice } from '@/shared/ui';
import { describePending } from './sync-messages';

type PendingSyncNoticeProps = {
  count: number;
  sending: boolean;
  onSend: () => void;
  /** Results of the last send and other warnings, one notice each. */
  messages: ReadonlyArray<string>;
};

/** The pending count, "Enviar agora" and the results, announced by one live region. */
export function PendingSyncNotice({ count, sending, onSend, messages }: PendingSyncNoticeProps) {
  return (
    // No box of its own while there is nothing to say, so the online page keeps its layout.
    <div>
      <div role="status">
        {count > 0 ? <p className="gb-review__text">{describePending(count)}</p> : null}
        {messages.map((message) => (
          <Notice key={message} kind="info" dismissible={false}>
            <p>{message}</p>
          </Notice>
        ))}
      </div>
      {count > 0 ? (
        <div className="gb-form__actions">
          <Button variant="secondary" loading={sending} onClick={onSend}>
            Enviar agora
          </Button>
        </div>
      ) : null}
    </div>
  );
}
