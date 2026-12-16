import type { Metadata } from 'next';
import { OfflineReview } from '@/modules/review';

export const metadata: Metadata = { title: 'Revisão' };

// Cached by the service worker: nothing personal may be rendered here (SPEC-021 CA-17).
export default function OfflineReviewPage() {
  return <OfflineReview />;
}
