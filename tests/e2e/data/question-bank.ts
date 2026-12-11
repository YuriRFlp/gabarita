import { randomUUID } from 'node:crypto';
import { adminClient } from '../support/users.ts';

// Fictitious content only (SPEC-006 § 4, ADR-025). Agencies are distinct from data/practice.ts so
// the two files never purge each other's rows.
export const FINAL_AGENCY = 'Tribunal Fictício Banco E2E';
export const PRELIMINARY_AGENCY = 'Conselho Fictício Banco E2E';
const AGENCIES = [FINAL_AGENCY, PRELIMINARY_AGENCY];

export const BOARD_NAME = 'Fundação Carlos Chagas';
export const BANK_TOPIC = 'redes';
export const OUTDATED_REASON = 'Norma fictícia revogada';
export const OUTDATED_REPLACED_BY = 'Norma Fictícia 2026';
export const OUTDATED_MARKED_ON = '01/12/2026';

export type SeededBank = { finalPaperId: string; preliminaryPaperId: string };

type Seed = {
  statement: string;
  annulled?: boolean;
  outdated?: boolean;
};

async function insertPaper(
  agency: string,
  agencyKind: 'court' | 'other',
  answerKeyStatus: 'final' | 'preliminary',
  seeds: Seed[],
): Promise<string> {
  const admin = adminClient();
  const paper = await admin
    .from('papers')
    .insert({
      exam_board_id: 'fcc',
      agency,
      agency_kind: agencyKind,
      year: 2024,
      position: 'Analista Fictício do Banco',
      answer_key_status: answerKeyStatus,
    })
    .select('id')
    .single();
  if (paper.error) throw paper.error;

  for (const [index, seed] of seeds.entries()) {
    const id = randomUUID();
    const inserted = await admin.from('questions').insert({
      id,
      paper_id: paper.data.id,
      number: index + 1,
      exam_board_id: 'fcc',
      format: 'multiple_choice',
      statement: seed.statement,
      options: ['A', 'B', 'C', 'D', 'E'].map((letter) => ({
        letter,
        text: `Alternativa fictícia ${letter}`,
      })),
      answer_key: 'B',
      source: 'past_paper',
      annulled: seed.annulled ?? false,
      ...(seed.outdated
        ? {
            outdated_reason: OUTDATED_REASON,
            outdated_replaced_by: OUTDATED_REPLACED_BY,
            outdated_at: '2026-12-01T15:00:00Z',
          }
        : {}),
    });
    if (inserted.error) throw inserted.error;
    const linked = await admin
      .from('question_topics')
      .insert({ question_id: id, topic_id: BANK_TOPIC });
    if (linked.error) throw linked.error;
  }
  return paper.data.id;
}

export async function purgeQuestionBank(): Promise<void> {
  const admin = adminClient();
  const papers = await admin.from('papers').select('id').in('agency', AGENCIES);
  if (papers.error) throw papers.error;
  const ids = papers.data.map((paper) => paper.id);
  if (ids.length === 0) return;
  const questions = await admin.from('questions').delete().in('paper_id', ids);
  if (questions.error) throw questions.error;
  const removed = await admin.from('papers').delete().in('id', ids);
  if (removed.error) throw removed.error;
}

/** A final paper with a regular, an annulled and an outdated question; and a preliminary one. */
export async function seedQuestionBank(): Promise<SeededBank> {
  await purgeQuestionBank();
  const finalPaperId = await insertPaper(FINAL_AGENCY, 'court', 'final', [
    { statement: 'Enunciado fictício regular do banco.' },
    { statement: 'Enunciado fictício anulado do banco.', annulled: true },
    { statement: 'Enunciado fictício desatualizado do banco.', outdated: true },
  ]);
  const preliminaryPaperId = await insertPaper(PRELIMINARY_AGENCY, 'other', 'preliminary', [
    { statement: 'Enunciado fictício de gabarito preliminar.' },
  ]);
  return { finalPaperId, preliminaryPaperId };
}

export async function topicName(topicId: string): Promise<string> {
  const { data, error } = await adminClient()
    .from('topics')
    .select('name')
    .eq('id', topicId)
    .single();
  if (error) throw error;
  return data.name;
}
