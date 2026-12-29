import { formatCalendarDay, plural } from '@/shared/utils/format';
import type {
  CatalogExam,
  Court,
  CourtSphere,
  ExamPosition,
  ExamShift,
  ExamStatus,
  JusticeBranch,
  MacroRegion,
  PositionLevel,
  ProgramBasis,
} from '../domain';

export const BRANCH_LABELS: Record<JusticeBranch, string> = {
  superior: 'Tribunais Superiores',
  federal: 'Justiça Federal',
  labor: 'Justiça do Trabalho',
  electoral: 'Justiça Eleitoral',
  military: 'Justiça Militar',
  state: 'Justiça Estadual',
};

export const SPHERE_LABELS: Record<CourtSphere, string> = {
  federal: 'Esfera federal',
  state: 'Esfera estadual',
};

export const MACRO_REGION_LABELS: Record<MacroRegion, string> = {
  north: 'Norte',
  northeast: 'Nordeste',
  midwest: 'Centro-Oeste',
  southeast: 'Sudeste',
  south: 'Sul',
};

export const LEVEL_LABELS: Record<PositionLevel, string> = {
  technician: 'Técnico',
  analyst: 'Analista',
};

export const STATUS_LABELS: Record<ExamStatus, string> = {
  expected: 'Previsto',
  authorized: 'Autorizado',
  board_defined: 'Banca definida',
  notice_published: 'Edital publicado',
  exam_taken: 'Prova realizada',
  result_published: 'Resultado publicado',
};

const SHIFT_LABELS: Record<ExamShift, string> = {
  morning: 'manhã',
  afternoon: 'tarde',
  evening: 'noite',
  full_day: 'dia inteiro',
};

const MONEY = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatRegion({ judicialRegion, macroRegion }: Court): string {
  const parts = [
    judicialRegion === null ? null : `${judicialRegion}ª Região`,
    macroRegion === null ? null : MACRO_REGION_LABELS[macroRegion],
  ].filter((part) => part !== null);
  return parts.length === 0 ? 'Nacional' : parts.join(' · ');
}

export function examTitle({ year }: Pick<CatalogExam, 'year'>): string {
  return year === null ? 'Concurso com ano a definir' : `Concurso de ${year}`;
}

export function formatSalary(salary: ExamPosition['initialSalary']): string {
  return salary === null ? '—' : `${MONEY.format(salary.amount)} (edital de ${salary.year})`;
}

export function formatExamDay({
  examDate,
  examShift,
}: Pick<ExamPosition, 'examDate' | 'examShift'>): string {
  if (examDate === null) return 'A definir';
  const day = formatCalendarDay(examDate);
  return examShift === null ? day : `${day}, ${SHIFT_LABELS[examShift]}`;
}

export function formatProgram(program: ProgramBasis): string {
  if (program.kind === 'not_read') return 'Programa não lido';
  if (program.kind === 'previous_notice') {
    return program.fromYear === null
      ? 'Programa do edital anterior'
      : `Programa do edital de ${program.fromYear}`;
  }
  const topics = program.covered + program.partial;
  return `Edital próprio: ${plural(topics, 'assunto cobrado', 'assuntos cobrados')}`;
}
