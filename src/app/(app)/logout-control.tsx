'use client';

import { LogoutButton } from '@/modules/auth';
import { unsentReviewsWarning } from '@/modules/review/client';

// The server layout cannot pass a function down, so the check is joined here, on the client.
// No userId goes along: this layout is also inside the cached offline shell (SPEC-021 § 10.5).
export function LogoutControl() {
  return <LogoutButton beforeLeave={unsentReviewsWarning} />;
}
