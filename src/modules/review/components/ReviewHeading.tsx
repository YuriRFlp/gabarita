'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** The heading of a side of the card; takes the focus when `focus` is set on arrival. */
export function ReviewHeading({ focus, children }: { focus: boolean; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus();
  }, [focus]);
  return (
    <h2 ref={heading} tabIndex={-1} className="gb-review__title">
      {children}
    </h2>
  );
}
