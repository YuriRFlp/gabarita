import type {
  BatchQuestion,
  ImportContext,
  PaperBatch,
  QuestionOption,
} from '../../src/modules/questions/domain/index.ts';

// Fictitious content only (SPEC-006 § 4, ADR-019): never text from a real paper or question platform.

export const L1_NUMBERS = [41, 42, 43, 44, 45, 46, 47, 48, 50] as const;
export const L1_SKIPPED_NUMBER = 49;
export const L1_ANNULLED_NUMBER = 47;
export const L1_EXPECTED_COUNT = 10;

export const IMPORT_CONTEXT: ImportContext = {
  examBoards: [
    { id: 'fcc', defaultFormat: 'multiple_choice' },
    { id: 'cebraspe', defaultFormat: 'true_false' },
  ],
  exams: [
    { id: 'trt99', examBoardId: 'fcc', year: 2024, court: 'TRT-99 (XX)' },
    { id: 'trf98', examBoardId: 'cebraspe', year: 2023, court: 'TRF-98' },
  ],
  topics: [
    {
      id: 'banco_dados',
      category: 'specific',
      subtopics: [
        { id: 'sub-sql', name: 'SQL' },
        { id: 'sub-modelagem', name: 'Modelagem' },
      ],
    },
    { id: 'redes', category: 'specific', subtopics: [{ id: 'sub-tcp', name: 'TCP/IP' }] },
    { id: 'portugues', category: 'general', subtopics: [] },
  ],
};

export function fictitiousOptions(count = 5): QuestionOption[] {
  return (['A', 'B', 'C', 'D', 'E'] as const)
    .slice(0, count)
    .map((letter) => ({ letter, text: `Alternativa fictícia ${letter}` }));
}

export function l1Question(number: number, overrides: Partial<BatchQuestion> = {}): BatchQuestion {
  const annulled = number === L1_ANNULLED_NUMBER;
  return {
    number,
    format: 'multiple_choice',
    baseText: null,
    statement: `Enunciado fictício da questão ${number} sobre consultas a um banco imaginário.`,
    options: fictitiousOptions(),
    answerKey: annulled ? null : 'B',
    annulled,
    topics: [{ topicId: number % 2 === 0 ? 'redes' : 'banco_dados', subtopicName: null }],
    commentaryMd: number % 3 === 0 ? 'Comentário fictício.' : null,
    outdated: null,
    ...overrides,
  };
}

export function l1Batch(overrides: Partial<PaperBatch> = {}): PaperBatch {
  return {
    paper: {
      examBoardId: 'fcc',
      agency: 'TRT-99',
      agencyKind: 'court',
      year: 2024,
      position: 'Analista Judiciário - Tecnologia da Informação',
      examId: null,
      sourceUrl: 'https://exemplo.gov.br/prova-ficticia.pdf',
      answerKeyStatus: 'final',
    },
    questions: L1_NUMBERS.map((number) => l1Question(number)),
    skipped: [{ number: L1_SKIPPED_NUMBER, reason: 'figure', note: 'diagrama fictício' }],
    ...overrides,
  };
}

/** L1 as the pasted JSON (snake_case keys), for the Zod schema tests. */
export function l1Json(): Record<string, unknown> & {
  paper: Record<string, unknown>;
  questions: Array<Record<string, unknown>>;
  skipped: Array<Record<string, unknown>>;
} {
  const batch = l1Batch();
  return {
    schema_version: 1,
    paper: {
      exam_board_id: batch.paper.examBoardId,
      agency: batch.paper.agency,
      agency_kind: batch.paper.agencyKind,
      year: batch.paper.year,
      position: batch.paper.position,
      exam_id: batch.paper.examId,
      source_url: batch.paper.sourceUrl,
      answer_key_status: batch.paper.answerKeyStatus,
    },
    questions: batch.questions.map((question) => ({
      number: question.number,
      format: question.format,
      base_text: question.baseText,
      statement: question.statement,
      options: question.options,
      answer_key: question.answerKey,
      annulled: question.annulled,
      topics: question.topics.map((topic) => ({
        topic_id: topic.topicId,
        subtopic: topic.subtopicName,
      })),
      commentary_md: question.commentaryMd,
      outdated: null,
    })),
    skipped: batch.skipped.map((skipped) => ({ ...skipped })),
  };
}

/** L2 (SPEC-006 § 10.4): L1 with a preliminary key and question 42 outdated. */
export function l2Json(): ReturnType<typeof l1Json> {
  const json = l1Json();
  json.paper.answer_key_status = 'preliminary';
  const question42 = json.questions.find((question) => question.number === 42)!;
  question42.outdated = {
    reason: 'Cobra a versão 2013 da norma fictícia NF-1',
    replaced_by: 'NF-1:2022',
    marked_on: '2026-11-30',
  };
  return json;
}

/** A generated (original) true/false question, as the domain receives it. */
export function generatedQuestion(overrides: Partial<BatchQuestion> = {}): BatchQuestion {
  return {
    number: null,
    format: 'true_false',
    baseText: null,
    statement: 'Item fictício: um índice imaginário sempre acelera escritas.',
    options: null,
    answerKey: 'E',
    annulled: false,
    topics: [{ topicId: 'banco_dados', subtopicName: 'SQL' }],
    commentaryMd: 'Errado: índices costumam custar nas escritas.',
    outdated: null,
    ...overrides,
  };
}
