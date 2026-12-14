import { randomUUID } from 'node:crypto';
import type { Database, DbClient } from '../../src/shared/supabase/types.ts';

type CardInsert = Database['public']['Tables']['cards']['Insert'];

/** A card already reviewed (state 2); `overrides` sets any column. */
export async function createCard(
  admin: DbClient,
  userId: string,
  overrides: Partial<CardInsert> & ({ question_id: string } | { subtopic_id?: string }),
): Promise<string> {
  const concept = overrides.question_id === undefined || overrides.question_id === null;
  const day = 86_400_000;
  const { data, error } = await admin
    .from('cards')
    .insert({
      user_id: userId,
      type: concept ? 'concept' : 'question',
      ...(concept ? { front: 'Frente fictícia', back: 'Verso fictício' } : {}),
      source: 'user',
      state: 2,
      stability: 10,
      difficulty: 5,
      scheduled_days: 10,
      reps: 2,
      due: new Date(Date.now() - day).toISOString(),
      last_review: new Date(Date.now() - 11 * day).toISOString(),
      ...overrides,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function readCardsOf(admin: DbClient, userId: string) {
  const { data, error } = await admin
    .from('cards')
    .select('*')
    .eq('user_id', userId)
    .order('created_at');
  if (error) throw error;
  return data;
}

export async function readLogsOf(admin: DbClient, userId: string) {
  const { data, error } = await admin
    .from('review_logs')
    .select('*, cards!inner(user_id)')
    .eq('cards.user_id', userId)
    .order('reviewed_at');
  if (error) throw error;
  return data;
}

/** A fictitious paper of its own; delete it with deletePaper after its questions. */
export async function createPaper(
  admin: DbClient,
  answerKeyStatus: 'preliminary' | 'final',
): Promise<string> {
  const { data, error } = await admin
    .from('papers')
    .insert({
      exam_board_id: 'fumarc',
      agency: 'TRT-99',
      agency_kind: 'court',
      year: 2024,
      position: `Cargo fictício ${randomUUID()}`,
      answer_key_status: answerKeyStatus,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function setPaperStatus(
  admin: DbClient,
  paperId: string,
  answerKeyStatus: 'preliminary' | 'final',
): Promise<void> {
  const { error } = await admin
    .from('papers')
    .update({ answer_key_status: answerKeyStatus })
    .eq('id', paperId);
  if (error) throw error;
}

export async function deletePaper(admin: DbClient, paperId: string): Promise<void> {
  const { error } = await admin.from('papers').delete().eq('id', paperId);
  if (error) throw error;
}

export async function setQuestionOutdated(
  admin: DbClient,
  questionId: string,
  outdated: boolean,
): Promise<void> {
  const { error } = await admin
    .from('questions')
    .update({
      outdated_reason: outdated ? 'Cobra a versão 2013 da norma fictícia NF-1' : null,
      outdated_replaced_by: outdated ? 'NF-1:2022' : null,
      outdated_at: outdated ? new Date().toISOString() : null,
    })
    .eq('id', questionId);
  if (error) throw error;
}
