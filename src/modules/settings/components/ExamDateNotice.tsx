import Link from 'next/link';
import { Notice } from '@/shared/ui';
import type { ExamDateNoticeData } from '../actions/get-exam-date-notice';

export type ExamDateNoticeProps = {
  notice: ExamDateNoticeData | null;
  /** Links to the settings page after the exam; off on the settings page itself. */
  settingsLink?: boolean;
};

/** 'YYYY-MM-DD' as dd/mm/aaaa, without going through a Date (the exam date is a calendar day). */
function formatExamDate(examDate: string): string {
  const [year, month, day] = examDate.split('-');
  return `${day}/${month}/${year}`;
}

function message({ phase, examDate, daysLeft }: ExamDateNoticeData): string {
  const date = formatExamDate(examDate);
  if (phase === 'exam_day') return 'Boa prova!';
  if (phase === 'after_exam') {
    return `A prova de ${date} já passou. Atualize o concurso-alvo ou a data.`;
  }
  const left = daysLeft === 1 ? 'falta 1 dia' : `faltam ${daysLeft} dias`;
  return `Reta final: ${left} para a prova de ${date}.`;
}

export function ExamDateNotice({ notice, settingsLink = false }: ExamDateNoticeProps) {
  if (notice === null) return null;
  return (
    <Notice kind="info" dismissible={false}>
      <p>{message(notice)}</p>
      {settingsLink && notice.phase === 'after_exam' ? (
        <Link href="/settings">Ir para Configurações</Link>
      ) : null}
    </Notice>
  );
}
