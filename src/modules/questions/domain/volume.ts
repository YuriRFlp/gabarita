import { addDays, calendarDate } from './calendar';

export type VolumeWindow = { inApp: number; external: number; total: number };
export type VolumeSummary = { last7Days: VolumeWindow; last30Days: VolumeWindow };

function countWindow(
  inAppDays: ReadonlyArray<string>,
  external: ReadonlyArray<{ answeredOn: string; questionCount: number }>,
  from: string,
  today: string,
): VolumeWindow {
  const inWindow = (day: string) => day >= from && day <= today;
  const inApp = inAppDays.filter(inWindow).length;
  const externalCount = external
    .filter((result) => inWindow(result.answeredOn))
    .reduce((sum, result) => sum + result.questionCount, 0);
  return { inApp, external: externalCount, total: inApp + externalCount };
}

/**
 * Question volume (docs/04 § Volume de questões, CA-58): in-app answers (blanks included) plus the
 * quantity of external results, by calendar day in America/Sao_Paulo; 7 days = today and the 6
 * previous days, 30 days = today and the 29 previous days.
 */
export function summarizeVolume(
  input: {
    /** One per answers row, blanks included. */
    inAppAnsweredAt: ReadonlyArray<Date>;
    external: ReadonlyArray<{ answeredOn: string; questionCount: number }>;
  },
  now: Date,
): VolumeSummary {
  const today = calendarDate(now);
  const inAppDays = input.inAppAnsweredAt.map(calendarDate);
  return {
    last7Days: countWindow(inAppDays, input.external, addDays(today, -6), today),
    last30Days: countWindow(inAppDays, input.external, addDays(today, -29), today),
  };
}
