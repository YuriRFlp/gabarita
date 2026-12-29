import { CalendarClock, CircleCheck, FileText, type LucideIcon } from 'lucide-react';
import { Tag } from '@/shared/ui';
import type { ExamStatus } from '../domain';
import { STATUS_LABELS } from './format';

const ICONS: Record<ExamStatus, LucideIcon> = {
  expected: CalendarClock,
  authorized: CalendarClock,
  board_defined: CalendarClock,
  notice_published: FileText,
  exam_taken: CircleCheck,
  result_published: CircleCheck,
};

export type ExamStatusTagProps = {
  status: ExamStatus;
  /** Shown after the label when the exam is not named nearby. */
  year?: number | null;
};

export function ExamStatusTag({ status, year = null }: ExamStatusTagProps) {
  const Icon = ICONS[status];
  return (
    <Tag>
      <Icon aria-hidden="true" strokeWidth={2} />
      {year === null ? STATUS_LABELS[status] : `${STATUS_LABELS[status]} (${year})`}
    </Tag>
  );
}
