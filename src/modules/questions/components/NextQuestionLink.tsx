'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

/** Takes the focus when the correction shows, so the keyboard goes straight on. */
export function NextQuestionLink({ href, describedBy }: { href: string; describedBy: string }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => link.current?.focus({ preventScroll: true }), []);
  return (
    <Link
      ref={link}
      className="gb-button gb-button--primary"
      href={href}
      aria-describedby={describedBy}
    >
      Próxima questão
      <ArrowRight aria-hidden="true" strokeWidth={2} />
    </Link>
  );
}
