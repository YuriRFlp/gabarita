// SPEC-018 rows in the local database: fictitious Q1 to Q3 (and Q5) linked to seed subtopics, and K1
// rewritten for their ids. No real exam text; statements start with a prefix purgeFictitiousBank knows.
import { randomUUID } from 'node:crypto';
import type {
  ErrorTutoring,
  ErrorTutoringItem,
} from '../../src/modules/error-tutor/domain/index.ts';
import type { DbClient, Json } from '../../src/shared/supabase/types.ts';
import { itemQ1, itemQ2, itemQ3 } from './error-tutoring.ts';
import { FICTITIOUS_AGENCY } from './question-bank.ts';

/** Seed subtopics the K1 cards point to (topic, exact name). */
export const SEED_SUBTOPICS = {
  normalization: { topicId: 'banco_dados', name: 'normalização' },
  sql: { topicId: 'banco_dados', name: 'SQL DDL/DML/DCL' },
  accessControl: { topicId: 'seg_gestao', name: 'ISO 27001/27002/27005/27701' },
  javaPoo: { topicId: 'linguagens_poo', name: 'Java' },
  javaPdpj: { topicId: 'pdpj_stack', name: 'Java' },
} as const;

export type TutorQuestions = {
  q1: string;
  q2: string;
  q3: string;
  /** Multiple choice on a paper with a preliminary answer key, answered wrong. */
  q5: string;
  /** Paper of Q1 and Q3 (final key, with source_key). */
  paperId: string;
  sourceKey: string;
  preliminaryPaperId: string;
};

export async function subtopicId(
  admin: DbClient,
  subtopic: { topicId: string; name: string },
): Promise<string> {
  const { data, error } = await admin
    .from('subtopics')
    .select('id')
    .eq('topic_id', subtopic.topicId)
    .eq('name', subtopic.name)
    .single();
  if (error) throw error;
  return data.id;
}

async function insertPaper(
  admin: DbClient,
  answerKeyStatus: 'final' | 'preliminary',
  sourceKey: string | null,
): Promise<string> {
  const { data, error } = await admin
    .from('papers')
    .insert({
      exam_board_id: 'fumarc',
      agency: FICTITIOUS_AGENCY,
      agency_kind: 'court',
      year: 2025,
      position: `Cargo fictício ${randomUUID()}`,
      answer_key_status: answerKeyStatus,
      source_key: sourceKey,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

const OPTIONS_4: Json = [
  { letter: 'A', text: 'Primeira forma normal' },
  { letter: 'B', text: 'Forma normal de Boyce-Codd' },
  { letter: 'C', text: 'Segunda forma normal' },
  { letter: 'D', text: 'Quarta forma normal' },
];
const OPTIONS_5: Json = [
  { letter: 'A', text: 'Avaliar' },
  { letter: 'B', text: 'Construir' },
  { letter: 'C', text: 'Executar' },
  { letter: 'D', text: 'Monitorar' },
  { letter: 'E', text: 'Entregar' },
];

async function insertQuestion(
  admin: DbClient,
  row: {
    paperId: string | null;
    number: number | null;
    format: 'multiple_choice' | 'true_false';
    statement: string;
    options: Json | null;
    answerKey: string;
    topics: ReadonlyArray<{ topicId: string; subtopicId: string | null }>;
  },
): Promise<string> {
  const { data, error } = await admin
    .from('questions')
    .insert({
      paper_id: row.paperId,
      number: row.number,
      exam_board_id: 'fumarc',
      format: row.format,
      statement: row.statement,
      options: row.options,
      answer_key: row.answerKey,
      source: 'past_paper',
    })
    .select('id')
    .single();
  if (error) throw error;
  const linked = await admin.from('question_topics').insert(
    row.topics.map((topic) => ({
      question_id: data.id,
      topic_id: topic.topicId,
      subtopic_id: topic.subtopicId,
    })),
  );
  if (linked.error) throw linked.error;
  return data.id;
}

/** Q1 (multiple choice, banco_dados), Q2 (true/false, seg_gestao), Q3 (governanca_ti), Q5 (preliminary). */
export async function createTutorQuestions(admin: DbClient): Promise<TutorQuestions> {
  const sourceKey = `ficticia-tutor-${randomUUID().slice(0, 8)}`;
  const paperId = await insertPaper(admin, 'final', sourceKey);
  const preliminaryPaperId = await insertPaper(admin, 'preliminary', null);
  const normalization = await subtopicId(admin, SEED_SUBTOPICS.normalization);
  const q1 = await insertQuestion(admin, {
    paperId,
    number: 12,
    format: 'multiple_choice',
    statement: 'Enunciado fictício do tutor: qual forma normal elimina dependências parciais?',
    options: OPTIONS_4,
    answerKey: 'C',
    topics: [{ topicId: 'banco_dados', subtopicId: normalization }],
  });
  const q2 = await insertQuestion(admin, {
    paperId: null,
    number: null,
    format: 'true_false',
    statement: 'Enunciado fictício do tutor: o acesso segue o menor privilégio.',
    options: null,
    answerKey: 'C',
    topics: [{ topicId: 'seg_gestao', subtopicId: null }],
  });
  const q3 = await insertQuestion(admin, {
    paperId,
    number: 40,
    format: 'multiple_choice',
    statement: 'Enunciado fictício do tutor: segundo a norma fictícia NF 1:2010, qual processo?',
    options: OPTIONS_5,
    answerKey: 'A',
    topics: [{ topicId: 'governanca_ti', subtopicId: null }],
  });
  const q5 = await insertQuestion(admin, {
    paperId: preliminaryPaperId,
    number: 7,
    format: 'multiple_choice',
    statement: 'Enunciado fictício do tutor: questão de prova com gabarito preliminar.',
    options: OPTIONS_4,
    answerKey: 'A',
    topics: [{ topicId: 'banco_dados', subtopicId: null }],
  });
  return { q1, q2, q3, q5, paperId, sourceKey, preliminaryPaperId };
}

export async function deleteTutorQuestions(admin: DbClient, rows: TutorQuestions): Promise<void> {
  for (const id of [rows.q1, rows.q2, rows.q3, rows.q5]) {
    const { error } = await admin.from('questions').delete().eq('id', id);
    if (error) throw error;
  }
  for (const id of [rows.paperId, rows.preliminaryPaperId]) {
    const { error } = await admin.from('papers').delete().eq('id', id);
    if (error) throw error;
  }
}

export type AnswerSpec = {
  questionId: string;
  answer: string | null;
  correct: boolean | null;
  confidence?: 'guess' | 'doubt' | 'certain' | null;
  answeredAt?: Date;
};

/** Inserts the answers (as the admin) and returns their ids in the same order. */
export async function insertAnswers(
  admin: DbClient,
  userId: string,
  answers: ReadonlyArray<AnswerSpec>,
): Promise<string[]> {
  const ids: string[] = [];
  for (const spec of answers) {
    const { data, error } = await admin
      .from('answers')
      .insert({
        user_id: userId,
        question_id: spec.questionId,
        answer: spec.answer,
        correct: spec.correct,
        confidence: spec.confidence ?? null,
        answered_at: (spec.answeredAt ?? new Date()).toISOString(),
      })
      .select('id')
      .single();
    if (error) throw error;
    ids.push(data.id);
  }
  return ids;
}

/** K1 (SPEC-018 § 4) for the database questions: same content, seed subtopic names. */
export function k1For(rows: Pick<TutorQuestions, 'q1' | 'q2' | 'q3'>): ErrorTutoring {
  const base1 = itemQ1();
  const base2 = itemQ2();
  const q1: ErrorTutoringItem = {
    ...base1,
    question_id: rows.q1,
    cards: base1.cards.map((card) => ({ ...card, subtopic: SEED_SUBTOPICS.normalization.name })),
  };
  const q2: ErrorTutoringItem = {
    ...base2,
    question_id: rows.q2,
    cards: base2.cards.map((card) => ({ ...card, subtopic: SEED_SUBTOPICS.accessControl.name })),
  };
  return { schema_version: 1, items: [q1, q2, itemQ3({ question_id: rows.q3 })] };
}

export function k1Raw(rows: Pick<TutorQuestions, 'q1' | 'q2' | 'q3'>): string {
  return JSON.stringify(k1For(rows), null, 2);
}

/** An open error tutoring request inserted directly, as startErrorTutoring would store it. */
export async function insertTutoringRequest(
  client: DbClient,
  input: {
    questionIds: ReadonlyArray<string>;
    answerIds: ReadonlyArray<string>;
    rawResponse?: string | null;
    status?: 'awaiting_response' | 'imported' | 'discarded';
  },
): Promise<string> {
  const { data, error } = await client
    .from('ai_requests')
    .insert({
      type: 'error_tutoring',
      mode: 'manual',
      prompt: 'Pacote fictício',
      raw_response: input.rawResponse ?? null,
      status: input.status ?? 'awaiting_response',
      imported_at: input.status === 'imported' ? new Date().toISOString() : null,
      reference: {
        skill: 'error-tutor',
        skill_version: '1.0.0',
        question_ids: [...input.questionIds],
        answer_ids: [...input.answerIds],
      },
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}
