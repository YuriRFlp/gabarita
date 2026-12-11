import { redirect } from 'next/navigation';
import { PRACTICE_ROUTE } from '@/modules/questions';

/** Until the bank page exists (SPEC-006, third delivery), "Questões" opens the practice. */
export default function QuestionsPage() {
  redirect(PRACTICE_ROUTE);
}
