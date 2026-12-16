import Link from 'next/link';
import { Notice } from '@/shared/ui';
import { REVIEW_ROUTE } from '../actions/routes';
import { formatClock } from './format';

type OfflineNoticeProps = {
  online: boolean;
  /** When what is on screen was downloaded. */
  generatedAt: Date;
  /** The device asked for another page and was sent here. */
  fromOther: boolean;
};

/** Says that the screen is the downloaded copy, and offers the way back once connected. */
export function OfflineNotice({ online, generatedAt, fromOther }: OfflineNoticeProps) {
  const downloaded = `revisando o que foi baixado às ${formatClock(generatedAt)}.`;
  const message = online
    ? `Você está conectado, ${downloaded}`
    : fromOther
      ? 'Sem conexão: só a revisão funciona offline.'
      : `Sem conexão: ${downloaded}`;
  return (
    <div role="status">
      <Notice kind="info" dismissible={false}>
        <p>{message}</p>
        {online ? (
          <Link className="gb-button gb-button--text" href={REVIEW_ROUTE}>
            Voltar para a revisão online
          </Link>
        ) : null}
      </Notice>
    </div>
  );
}
