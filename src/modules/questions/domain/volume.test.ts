import { describe, expect, it } from 'vitest';
import { summarizeVolume } from './volume';

// 20/11/2026 15h in Brasília.
const NOW = new Date('2026-11-20T18:00:00Z');

describe('summarizeVolume — CA-58', () => {
  it('is all zero without data', () => {
    const empty = { inApp: 0, external: 0, total: 0 };
    expect(summarizeVolume({ inAppAnsweredAt: [], external: [] }, NOW)).toEqual({
      last7Days: empty,
      last30Days: empty,
    });
  });

  it('counts an answer at 00h00 of 14/11 in Brasília (03h00 UTC) in the 7 days', () => {
    const summary = summarizeVolume(
      { inAppAnsweredAt: [new Date('2026-11-14T03:00:00Z')], external: [] },
      NOW,
    );
    expect(summary.last7Days.inApp).toBe(1);
    expect(summary.last30Days.inApp).toBe(1);
  });

  it('counts an answer at 23h59 of 13/11 in Brasília only in the 30 days', () => {
    const summary = summarizeVolume(
      { inAppAnsweredAt: [new Date('2026-11-14T02:59:00Z')], external: [] },
      NOW,
    );
    expect(summary.last7Days.inApp).toBe(0);
    expect(summary.last30Days.inApp).toBe(1);
  });

  it('counts an external result of 13/11 only in the 30 days and drops one of 21/10', () => {
    const summary = summarizeVolume(
      {
        inAppAnsweredAt: [],
        external: [
          { answeredOn: '2026-11-13', questionCount: 20 },
          { answeredOn: '2026-10-22', questionCount: 5 },
          { answeredOn: '2026-10-21', questionCount: 7 },
        ],
      },
      NOW,
    );
    expect(summary.last7Days.external).toBe(0);
    expect(summary.last30Days.external).toBe(25);
  });

  it('adds in-app answers (blanks included, one per row) and external quantities', () => {
    const today = new Date('2026-11-20T12:00:00Z');
    const summary = summarizeVolume(
      {
        inAppAnsweredAt: [today, today, today],
        external: [{ answeredOn: '2026-11-20', questionCount: 20 }],
      },
      NOW,
    );
    expect(summary.last7Days).toEqual({ inApp: 3, external: 20, total: 23 });
    expect(summary.last30Days).toEqual({ inApp: 3, external: 20, total: 23 });
  });
});
