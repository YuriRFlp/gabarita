'use client';

import { useEffect, useRef } from 'react';

export const RATED_MESSAGE = 'Nota registrada';

export function RatedStatus() {
  const region = useRef<HTMLParagraphElement>(null);
  // Written after mounting: screen readers announce changes to a live region, not its first content.
  useEffect(() => {
    if (region.current) region.current.textContent = RATED_MESSAGE;
  }, []);
  return <p ref={region} role="status" className="gb-review__status" />;
}
