import type {
  AgencyKind,
  BatchQuestion,
  ImportContext,
  OptionLetter,
  PaperBatch,
  QuestionFormat,
  SkippedQuestion,
} from './question-types';

export type FileTopic = {
  topicId: string;
  subtopic: string | null;
  confidence: 'high' | 'medium' | 'low';
};

export type ExamPaperQuestion = {
  id: string;
  number: number;
  section: string;
  stimulusId: string | null;
  command: string | null;
  statement: string;
  options: ReadonlyArray<{ key: OptionLetter; text: string }> | null;
  answer: string | null;
  status: 'valida' | 'anulada';
  hasFigure: boolean;
  topics: ReadonlyArray<FileTopic>;
  needsManualCheck: string | null;
  outdated: { reason: string; replacedBy: string; markedOn: string } | null;
};

/** What the loader reads from an exam_paper 1.1 file; actions/ parses the shape (SPEC-022). */
export type ExamPaperFile = {
  schemaVersion: '1.1';
  id: string;
  agencyKind: AgencyKind;
  courtId: string | null;
  court: string;
  year: number;
  examBoard: string;
  position: string;
  specialty: string | null;
  format: QuestionFormat;
  taxonomyEdition: boolean;
  answerKey: { status: 'definitivo' | 'preliminar' };
  sources: ReadonlyArray<{ kind: string; url: string | null }>;
  stimuli: ReadonlyArray<{ id: string; title: string | null; text: string }>;
  questions: ReadonlyArray<ExamPaperQuestion>;
};

export const EXAM_BOARD_NAME_TO_ID: Readonly<Record<string, string>> = {
  AOCP: 'aocp',
  Cebraspe: 'cebraspe',
  FCC: 'fcc',
  FGV: 'fgv',
  Fumarc: 'fumarc',
  IBFC: 'ibfc',
  'Instituto AOCP': 'aocp',
  Vunesp: 'vunesp',
};

/** Domains of boards and public bodies; a booklet from anywhere else is not loaded (ADR-018). */
export const OFFICIAL_SOURCE_HOSTS: ReadonlyArray<string> = [
  'jus.br',
  'gov.br',
  'cebraspe.org.br',
  'cespe.unb.br',
  'concursosfcc.com.br',
  'fgv.br',
  'fumarc.com.br',
  'fumarc.org.br',
  'ibfc.org.br',
  'institutoaocp.org.br',
  'vunesp.com.br',
];

export type FileIssue =
  | { kind: 'unknown_exam_board'; name: string }
  | { kind: 'missing_official_source'; sourceKey: string }
  | { kind: 'unofficial_source'; host: string }
  | { kind: 'unclassified' | 'needs_manual_check'; number: number };

export type LowConfidence = { number: number; topicId: string };

export type ExamPaperConversion =
  | { ok: true; batch: PaperBatch; sourceKey: string; lowConfidence: ReadonlyArray<LowConfidence> }
  | { ok: false; issues: ReadonlyArray<FileIssue> };

function httpsHost(url: string): string | null {
  const parsed = URL.parse(url);
  return parsed?.protocol === 'https:' ? parsed.hostname : null;
}

function isOfficialHost(host: string): boolean {
  return OFFICIAL_SOURCE_HOSTS.some(
    (official) => host === official || host.endsWith(`.${official}`),
  );
}

function officialBooklet(
  file: ExamPaperFile,
): { ok: true; url: string } | { ok: false; issue: FileIssue } {
  let unofficial: string | null = null;
  for (const source of file.sources) {
    if (source.kind !== 'caderno' || source.url === null) continue;
    const host = httpsHost(source.url);
    if (host === null) continue;
    if (isOfficialHost(host)) return { ok: true, url: source.url };
    unofficial = host;
  }
  const issue: FileIssue =
    unofficial === null
      ? { kind: 'missing_official_source', sourceKey: file.id }
      : { kind: 'unofficial_source', host: unofficial };
  return { ok: false, issue };
}

function baseText(file: ExamPaperFile, question: ExamPaperQuestion): string | null {
  const stimulus = file.stimuli.find((candidate) => candidate.id === question.stimulusId);
  const block = stimulus ? [stimulus.title, stimulus.text].filter(Boolean).join('\n') : null;
  return [block, question.command].filter(Boolean).join('\n\n') || null;
}

function toBatchQuestion(file: ExamPaperFile, question: ExamPaperQuestion): BatchQuestion {
  return {
    number: question.number,
    format: file.format,
    baseText: baseText(file, question),
    statement: question.statement,
    options: question.options?.map((option) => ({ letter: option.key, text: option.text })) ?? null,
    answerKey: question.answer,
    annulled: question.status === 'anulada',
    topics: question.topics.map((topic) => ({
      topicId: topic.topicId,
      subtopicName: topic.subtopic,
    })),
    // Past papers carry no third-party commentary (ADR-018).
    commentaryMd: null,
    outdated: question.outdated,
  };
}

/** General-topic questions and questions that depend on a figure stay out of the bank (SPEC-006). */
function skipReason(
  question: ExamPaperQuestion,
  ctx: ImportContext,
): SkippedQuestion['reason'] | null {
  const general = question.topics.every(
    (topic) =>
      ctx.topics.find((candidate) => candidate.id === topic.topicId)?.category === 'general',
  );
  if (general) return 'general_topic';
  return question.hasFigure ? 'figure' : null;
}

export function examPaperToBatch(file: ExamPaperFile, ctx: ImportContext): ExamPaperConversion {
  const issues: FileIssue[] = [];
  const examBoardId = EXAM_BOARD_NAME_TO_ID[file.examBoard];
  if (examBoardId === undefined) issues.push({ kind: 'unknown_exam_board', name: file.examBoard });

  const booklet = officialBooklet(file);
  if (!booklet.ok) issues.push(booklet.issue);

  const questions: BatchQuestion[] = [];
  const skipped: SkippedQuestion[] = [];
  const lowConfidence: LowConfidence[] = [];
  for (const question of file.questions) {
    const { number } = question;
    if (question.needsManualCheck !== null) issues.push({ kind: 'needs_manual_check', number });
    if (question.topics.length === 0) {
      issues.push({ kind: 'unclassified', number });
      continue;
    }
    const reason = skipReason(question, ctx);
    if (reason !== null) {
      skipped.push({ number, reason, note: null });
      continue;
    }
    questions.push(toBatchQuestion(file, question));
    for (const topic of question.topics) {
      if (topic.confidence === 'low') lowConfidence.push({ number, topicId: topic.topicId });
    }
  }

  if (issues.length > 0 || examBoardId === undefined || !booklet.ok) return { ok: false, issues };

  const exam = file.taxonomyEdition
    ? ctx.exams.find(
        (candidate) =>
          candidate.id === file.courtId &&
          candidate.examBoardId === examBoardId &&
          candidate.year === file.year,
      )
    : undefined;

  return {
    ok: true,
    sourceKey: file.id,
    lowConfidence,
    batch: {
      paper: {
        examBoardId,
        agency: file.court,
        agencyKind: file.agencyKind,
        year: file.year,
        position: file.specialty ? `${file.position} – ${file.specialty}` : file.position,
        examId: exam?.id ?? null,
        sourceUrl: booklet.url,
        answerKeyStatus: file.answerKey.status === 'definitivo' ? 'final' : 'preliminary',
      },
      questions,
      skipped,
    },
  };
}
