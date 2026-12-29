import { randomUUID } from 'node:crypto';
import { PERSONAL_TABLES } from '../../scripts/public-tables.ts';
import type { DbClient } from '../../src/shared/supabase/types.ts';

export { PERSONAL_TABLES };

export type PersonalRows = { cardId: string; mockExamId: string };

export type ReferenceRows = {
  subtopicId: string;
  questionId: string;
  promptId: string;
  examId: string;
  positionId: string;
  examPositionId: string;
};

function check(error: { message: string } | null, step: string): void {
  if (error) throw new Error(`${step}: ${error.message}`);
}

/** Reference rows the personal rows point to; created with the admin client and removed by the caller. */
export async function createReferenceRows(admin: DbClient): Promise<ReferenceRows> {
  const topic = await admin.from('topics').select('id').limit(1).single();
  check(topic.error, 'select topic');
  if (!topic.data) throw new Error('select topic: no row');
  const board = await admin.from('exam_boards').select('id').limit(1).single();
  check(board.error, 'select exam board');
  if (!board.data) throw new Error('select exam board: no row');
  const subtopicId = randomUUID();
  const questionId = randomUUID();
  const promptId = randomUUID();
  const subtopic = await admin
    .from('subtopics')
    .insert({ id: subtopicId, topic_id: topic.data.id, name: `Cascade ${subtopicId}` });
  check(subtopic.error, 'insert subtopic');
  const question = await admin.from('questions').insert({
    id: questionId,
    exam_board_id: board.data.id,
    format: 'true_false',
    statement: `Cascade ${questionId}`,
    answer_key: 'C',
    source: 'user',
  });
  check(question.error, 'insert question');
  const prompt = await admin
    .from('essay_prompts')
    .insert({ id: promptId, type: 'general_essay', title: 't', statement: 's', source: 'user' });
  check(prompt.error, 'insert essay prompt');
  // A catalog exam of its own, so user_targets does not depend on which positions the seed carries.
  const examId = `test_${randomUUID()}`;
  const positionId = `test_${randomUUID()}`;
  const examPositionId = `${examId}__${positionId}`;
  const exam = await admin.from('exams').insert({ id: examId, status: 'expected', active: false });
  check(exam.error, 'insert exam');
  const position = await admin.from('positions').insert({
    id: positionId,
    level: 'analyst',
    specialty: `Cascade ${positionId}`,
    family: 'general_it',
  });
  check(position.error, 'insert position');
  const examPosition = await admin.from('exam_positions').insert({
    id: examPositionId,
    exam_id: examId,
    position_id: positionId,
    notice_title: 'Cargo fictício',
  });
  check(examPosition.error, 'insert exam position');
  return { subtopicId, questionId, promptId, examId, positionId, examPositionId };
}

export async function deleteReferenceRows(admin: DbClient, rows: ReferenceRows): Promise<void> {
  check((await admin.from('exams').delete().eq('id', rows.examId)).error, 'delete exam');
  check(
    (await admin.from('positions').delete().eq('id', rows.positionId)).error,
    'delete position',
  );
  check(
    (await admin.from('essay_prompts').delete().eq('id', rows.promptId)).error,
    'delete essay prompt',
  );
  check(
    (await admin.from('questions').delete().eq('id', rows.questionId)).error,
    'delete question',
  );
  check(
    (await admin.from('subtopics').delete().eq('id', rows.subtopicId)).error,
    'delete subtopic',
  );
}

/** One row in every personal table plus the child tables (review_logs, mock_exam_questions). */
export async function createPersonalRows(
  admin: DbClient,
  userId: string,
  reference: ReferenceRows,
): Promise<PersonalRows> {
  const rubric = await admin.from('rubrics').select('id').limit(1).single();
  check(rubric.error, 'select rubric');
  if (!rubric.data) throw new Error('select rubric: no row');
  const exams = await admin.from('exams').select('id').eq('active', true).limit(2);
  check(exams.error, 'select exams');
  if (!exams.data?.[0]) throw new Error('select exams: no row');
  const examIds = exams.data.map((exam) => exam.id);
  const firstExamId = examIds[0] as string;
  const sessionId = randomUUID();
  const mockExamId = randomUUID();
  const cardId = randomUUID();

  check(
    (
      await admin.from('materials').insert({
        user_id: userId,
        subtopic_id: reference.subtopicId,
        type: 'note',
        title: 'Nota',
        content_md: '# nota',
        source: 'user',
      })
    ).error,
    'materials',
  );
  check((await admin.from('settings').insert({ user_id: userId })).error, 'settings');
  check(
    (await admin.from('study_sessions').insert({ id: sessionId, user_id: userId, type: 'cycle' }))
      .error,
    'study_sessions',
  );
  check(
    (
      await admin.from('schedule_items').insert({
        user_id: userId,
        date: '2026-12-03',
        type: 'cycle',
        minutes: 50,
        session_id: sessionId,
      })
    ).error,
    'schedule_items',
  );
  check(
    (
      await admin
        .from('mock_exams')
        .insert({ id: mockExamId, user_id: userId, exam_id: firstExamId, time_limit_min: 240 })
    ).error,
    'mock_exams',
  );
  check(
    (
      await admin.from('mock_exam_questions').insert({
        mock_exam_id: mockExamId,
        question_id: reference.questionId,
        sort_order: 1,
        subject: 'specific',
      })
    ).error,
    'mock_exam_questions',
  );
  check(
    (
      await admin.from('answers').insert({
        user_id: userId,
        question_id: reference.questionId,
        answer: 'C',
        correct: true,
        confidence: 'certain',
        mock_exam_id: mockExamId,
      })
    ).error,
    'answers',
  );
  check(
    (
      await admin.from('cards').insert({
        id: cardId,
        user_id: userId,
        type: 'concept',
        front: 'f',
        back: 'v',
        source: 'user',
      })
    ).error,
    'cards',
  );
  check(
    (
      await admin.from('review_logs').insert({
        card_id: cardId,
        rating: 3,
        state: 2,
        due: new Date().toISOString(),
        stability: 1,
        difficulty: 5,
        elapsed_days: 0,
        last_elapsed_days: 0,
        scheduled_days: 1,
      })
    ).error,
    'review_logs',
  );
  check(
    (
      await admin.from('essays').insert({
        user_id: userId,
        prompt_id: reference.promptId,
        rubric_id: rubric.data.id,
        text: 'texto',
        lines: 10,
      })
    ).error,
    'essays',
  );
  check(
    (
      await admin
        .from('ai_requests')
        .insert({ user_id: userId, type: 'summary', mode: 'manual', prompt: 'p' })
    ).error,
    'ai_requests',
  );
  check(
    (
      await admin
        .from('exam_weights')
        .insert({ user_id: userId, exam_id: examIds[1] ?? firstExamId, weight: 1 })
    ).error,
    'exam_weights',
  );
  const topic = await admin.from('topics').select('id').limit(1).single();
  check(topic.error, 'select topic');
  if (!topic.data) throw new Error('select topic: no row');
  check(
    (
      await admin.from('external_results').insert({
        user_id: userId,
        topic_id: topic.data.id,
        question_count: 10,
        correct_count: 7,
        answered_on: new Date().toISOString().slice(0, 10),
      })
    ).error,
    'external_results',
  );
  check(
    (
      await admin
        .from('user_targets')
        .insert({ user_id: userId, exam_position_id: reference.examPositionId, weight: 5 })
    ).error,
    'user_targets',
  );
  return { cardId, mockExamId };
}

/** Rows of the user in each personal table and, through the parents, in the child tables. */
export async function countRowsByTable(
  admin: DbClient,
  userId: string,
  rows: PersonalRows,
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  // The list comes from the classification; the cast only satisfies the typed client (every table has user_id).
  for (const table of PERSONAL_TABLES) {
    const { count, error } = await admin
      .from(table as 'cards')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId);
    check(error, `count ${table}`);
    counts[table] = count ?? 0;
  }
  const logs = await admin
    .from('review_logs')
    .select('*', { count: 'exact', head: true })
    .eq('card_id', rows.cardId);
  check(logs.error, 'count review_logs');
  counts.review_logs = logs.count ?? 0;
  const questions = await admin
    .from('mock_exam_questions')
    .select('*', { count: 'exact', head: true })
    .eq('mock_exam_id', rows.mockExamId);
  check(questions.error, 'count mock_exam_questions');
  counts.mock_exam_questions = questions.count ?? 0;
  return counts;
}
