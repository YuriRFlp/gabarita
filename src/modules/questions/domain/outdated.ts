// Explicit extension: scripts/audit-outdated.ts loads this file directly with Node's type stripping.
import { calendarDate, OLDEST_ALLOWED_DATE } from './calendar.ts';

export const MAX_OUTDATED_REASON_LENGTH = 500;
export const MAX_OUTDATED_REPLACED_BY_LENGTH = 200;
export const MAX_EXCERPT_LENGTH = 160;

export type OutdatedPattern = {
  id: string;
  /** Tested against accent-folded, lower-cased text with whitespace collapsed. */
  match: RegExp;
  oldNorm: string;
  replacedBy: string;
  replacedInYear: number;
};

export type OutdatedCandidate = {
  paperId: string;
  questionNumber: number;
  patternId: string;
  oldNorm: string;
  replacedBy: string;
  /** high = the paper predates the replacement; low = it may already ask the new version (CA-70). */
  relevance: 'high' | 'low';
  excerpt: string;
};

// "Resolução CNJ nº 182/2013", "Res. CNJ 182", "CNJ nº 182": folded text keeps "nº" as "nº"/"no"/"n.".
function cnjResolution(number: number): RegExp {
  const prefix = String.raw`(?:\b(?:resolucao|res\.)\s*(?:(?:do\s+)?cnj\s*)?|\bcnj\s*)`;
  return new RegExp(String.raw`${prefix}(?:n\S{0,2}\s*)?${number}\b(?!\s*[.,]\d)`);
}

/** Initial list (SPEC-006 § 10.5); data, so it can grow without changing findOutdatedCandidates. */
export const OUTDATED_PATTERNS: ReadonlyArray<OutdatedPattern> = [
  {
    id: 'lei_8666',
    match:
      /\b8\.?666\b|\b10\.?520\b|\b12\.?462\b|\brdc\b|regime diferenciado de contratac|\blei de licitacoes\b(?![^.]{0,20}14\.?133)/,
    oldNorm: 'Lei 8.666/1993 (e Lei 10.520/2002, RDC)',
    replacedBy: 'Lei 14.133/2021',
    replacedInYear: 2021,
  },
  {
    id: 'itil_v3',
    match:
      /\bitil\b(?!\s*(?:v\.?\s*)?4\b)|\b(?:estrategia|desenho|transicao|operacao) de servicos?\b|ciclo de vida do servico/,
    oldNorm: 'ITIL v3 / ITIL 2011',
    replacedBy: 'ITIL 4',
    replacedInYear: 2019,
  },
  {
    id: 'cobit_5',
    match: /\bcobit\b(?!\s*2019)/,
    oldNorm: 'COBIT 5 (e COBIT 4.1)',
    replacedBy: 'COBIT 2019',
    replacedInYear: 2018,
  },
  {
    id: 'pmbok_6',
    match: /\bpmbok\b(?![^a-z0-9]{0,4}7)|\bareas? de conhecimento\b|\bgrupos? de processos\b/,
    oldNorm: 'PMBOK 6ª edição e anteriores',
    replacedBy: 'PMBOK 7ª edição',
    replacedInYear: 2021,
  },
  {
    id: 'iso27002_2013',
    match: /\b27002\b(?!\s*[:/]\s*2022)|\b14 secoes\b|\b114 controles\b/,
    oldNorm: 'ISO/IEC 27002:2013',
    replacedBy: 'ISO/IEC 27002:2022',
    replacedInYear: 2022,
  },
  {
    id: 'iso27001_2013',
    match: /\b27001\b(?!\s*[:/]\s*2022)|\b114 controles\b/,
    oldNorm: 'ISO/IEC 27001:2013',
    replacedBy: 'ISO/IEC 27001:2022',
    replacedInYear: 2022,
  },
  {
    id: 'cnj_182',
    match: cnjResolution(182),
    oldNorm: 'Resolução CNJ 182/2013',
    replacedBy: 'Resolução CNJ 468/2022',
    replacedInYear: 2022,
  },
  {
    id: 'cnj_211',
    match: cnjResolution(211),
    oldNorm: 'Resolução CNJ 211/2015',
    replacedBy: 'Resolução CNJ 370/2021',
    replacedInYear: 2021,
  },
  {
    id: 'cnj_91',
    match: cnjResolution(91),
    oldNorm: 'Resolução CNJ 91/2009 (MoReq-Jus)',
    replacedBy: 'Resolução CNJ 522/2023 e 574/2024',
    replacedInYear: 2023,
  },
  {
    id: 'in_sgd_01_2019',
    match:
      /\binstrucao normativa\b[^.]{0,40}?\b0?1\b[^.]{0,30}?\b2019\b|\bin\s+(?:sgd\/me\s+)?(?:n\S{0,2}\s*)?0?1\s*\/\s*2019\b/,
    oldNorm: 'IN SGD/ME 1/2019',
    replacedBy: 'IN SGD/ME 94/2022',
    replacedInYear: 2022,
  },
  {
    id: 'owasp_2017',
    match: /\bowasp top ?(?:10|ten)\b(?!\s*[-–:(]?\s*2021)/,
    oldNorm: 'OWASP Top 10 2017 (e 2013)',
    replacedBy: 'OWASP Top 10 2021',
    replacedInYear: 2021,
  },
  {
    id: 'wcag_20',
    match: /\bwcag\b(?!\s*2\.2)|\bemag\b(?!\s*(?:versao\s*)?3\.1)/,
    oldNorm: 'WCAG 2.0 / eMAG 3.0',
    replacedBy: 'WCAG 2.2 / eMAG 3.1',
    replacedInYear: 2023,
  },
];

type FoldedText = { original: string; folded: string; originalIndex: ReadonlyArray<number> };

function foldText(text: string): FoldedText {
  const original = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  let folded = '';
  const originalIndex: number[] = [];
  let index = 0;
  for (const char of original) {
    const piece = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (let repeat = 0; repeat < piece.length; repeat += 1) originalIndex.push(index);
    folded += piece;
    index += char.length;
  }
  return { original, folded, originalIndex };
}

function excerptAround(text: FoldedText, foldedStart: number, foldedLength: number): string {
  const { original } = text;
  if (original.length <= MAX_EXCERPT_LENGTH) return original;
  const start = text.originalIndex[foldedStart] ?? 0;
  const end = (text.originalIndex[foldedStart + foldedLength - 1] ?? start) + 1;
  const room = MAX_EXCERPT_LENGTH - 2;
  const from = Math.max(
    0,
    Math.min(start - Math.floor((room - (end - start)) / 2), original.length - room),
  );
  const to = Math.min(original.length, from + room);
  const prefix = from > 0 ? '…' : '';
  const suffix = to < original.length ? '…' : '';
  return `${prefix}${original.slice(from, to).trim()}${suffix}`;
}

/** One candidate per question and matched pattern; comparison ignores case and accents (CA-70). */
export function findOutdatedCandidates(
  papers: ReadonlyArray<{
    id: string;
    year: number;
    questions: ReadonlyArray<{ number: number; text: string }>;
  }>,
  patterns: ReadonlyArray<OutdatedPattern>,
): ReadonlyArray<OutdatedCandidate> {
  const candidates: OutdatedCandidate[] = [];
  for (const paper of papers) {
    for (const question of paper.questions) {
      const text = foldText(question.text);
      for (const pattern of patterns) {
        const found = pattern.match.exec(text.folded);
        if (!found) continue;
        candidates.push({
          paperId: paper.id,
          questionNumber: question.number,
          patternId: pattern.id,
          oldNorm: pattern.oldNorm,
          replacedBy: pattern.replacedBy,
          relevance: paper.year < pattern.replacedInYear ? 'high' : 'low',
          excerpt: excerptAround(text, found.index, found[0].length),
        });
      }
    }
  }
  return candidates;
}

export type OutdatedMarkInput = { reason: string; replacedBy: string; markedOn: string };
export type OutdatedMarkValidationIssue =
  'reason_length' | 'replaced_by_length' | 'future_date' | 'date_too_old';

/** markedOn is a YYYY-MM-DD calendar day; "future" is judged in America/Sao_Paulo (CA-61). */
export function validateOutdatedMark(
  input: OutdatedMarkInput,
  now: Date,
):
  | { ok: true; value: OutdatedMarkInput }
  | { ok: false; issues: ReadonlyArray<OutdatedMarkValidationIssue> } {
  const reason = input.reason.trim();
  const replacedBy = input.replacedBy.trim();
  const issues: OutdatedMarkValidationIssue[] = [];
  if (reason.length < 1 || reason.length > MAX_OUTDATED_REASON_LENGTH) issues.push('reason_length');
  if (replacedBy.length < 1 || replacedBy.length > MAX_OUTDATED_REPLACED_BY_LENGTH) {
    issues.push('replaced_by_length');
  }
  if (input.markedOn > calendarDate(now)) issues.push('future_date');
  if (input.markedOn < OLDEST_ALLOWED_DATE) issues.push('date_too_old');
  return issues.length > 0
    ? { ok: false, issues }
    : { ok: true, value: { reason, replacedBy, markedOn: input.markedOn } };
}

const OUTDATED_MARK_MESSAGES: Record<OutdatedMarkValidationIssue, string> = {
  reason_length: `Informe o motivo, com até ${MAX_OUTDATED_REASON_LENGTH} caracteres.`,
  replaced_by_length: `Informe a norma que substitui, com até ${MAX_OUTDATED_REPLACED_BY_LENGTH} caracteres.`,
  future_date: 'A data da marcação não pode estar no futuro.',
  date_too_old: 'A data da marcação não pode ser anterior a 01/01/2000.',
};

export function describeOutdatedMarkIssue(issue: OutdatedMarkValidationIssue): string {
  return OUTDATED_MARK_MESSAGES[issue];
}
