import { PageSection } from '@/shared/ui';
import { formatQuestionCount } from '../actions/display';
import type { VolumeSummary as Volume, VolumeWindow } from '../domain';

function Window({ label, window }: { label: string; window: VolumeWindow }) {
  return (
    <div className="gb-volume__window">
      <dt>{label}</dt>
      <dd>
        <strong>{formatQuestionCount(window.total)}</strong>
        <span>
          {window.inApp} na aplicação · {window.external} externas
        </span>
      </dd>
    </div>
  );
}

export type VolumeSummaryProps = { volume: Volume };

/** Question volume of the last 7 and 30 days, app plus external results (CA-58). */
export function VolumeSummary({ volume }: VolumeSummaryProps) {
  return (
    <PageSection id="volume" title="Volume de questões">
      <dl className="gb-volume">
        <Window label="Últimos 7 dias" window={volume.last7Days} />
        <Window label="Últimos 30 dias" window={volume.last30Days} />
      </dl>
    </PageSection>
  );
}
