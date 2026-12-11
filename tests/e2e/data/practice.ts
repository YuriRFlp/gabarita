import { randomUUID } from 'node:crypto';
import { adminClient } from '../support/users.ts';

// Fictitious content only (SPEC-006 § 4, ADR-025).
const AGENCIES = ['TRT-98', 'TRF-97', 'Órgão Fictício E2E'];

export const MC_TOPIC = 'redes';
export const TRUE_FALSE_TOPIC = 'banco_dados';
export const OTHER_AGENCY_TOPIC = 'sist_operacionais';

type Seed = {
  topicId: string;
  statement: string;
  trueFalse?: boolean;
};

async function insertPaper(
  agency: string,
  agencyKind: 'court' | 'other',
  seeds: Seed[],
  answerKeyStatus: 'final' | 'preliminary' = 'final',
) {
  const admin = adminClient();
  const paper = await admin
    .from('papers')
    .insert({
      exam_board_id: 'fcc',
      agency,
      agency_kind: agencyKind,
      year: 2024,
      position: 'Analista de TI (fictício)',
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
      format: seed.trueFalse ? 'true_false' : 'multiple_choice',
      statement: seed.statement,
      options: seed.trueFalse
        ? null
        : ['A', 'B', 'C', 'D', 'E'].map((letter) => ({
            letter,
            text: `Alternativa fictícia ${letter}`,
          })),
      answer_key: seed.trueFalse ? 'C' : 'B',
      source: 'past_paper',
    });
    if (inserted.error) throw inserted.error;
    const linked = await admin
      .from('question_topics')
      .insert({ question_id: id, topic_id: seed.topicId });
    if (linked.error) throw linked.error;
  }
}

export async function purgePracticeBank(): Promise<void> {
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

export async function seedPracticeBank(): Promise<void> {
  await purgePracticeBank();
  // A fenced block and a long table, to check that neither widens a 360 px screen.
  const markup = [
    '',
    '```',
    'enunciado_ficticio --opcao-muito-longa=valor --outra-opcao-muito-longa=outro-valor',
    '```',
    '',
    '| coluna_ficticia_um | coluna_ficticia_dois | coluna_ficticia_tres |',
    '|---|---|---|',
    '| valor_ficticio_um | valor_ficticio_dois | valor_ficticio_tres |',
  ].join('\n');
  await insertPaper('TRT-98', 'court', [
    { topicId: MC_TOPIC, statement: `Enunciado fictício um da prática.${markup}` },
    { topicId: MC_TOPIC, statement: `Enunciado fictício dois da prática.${markup}` },
  ]);
  await insertPaper(
    'TRF-97',
    'court',
    [{ topicId: TRUE_FALSE_TOPIC, statement: 'Item fictício da prática.', trueFalse: true }],
    'preliminary',
  );
  await insertPaper('Órgão Fictício E2E', 'other', [
    { topicId: OTHER_AGENCY_TOPIC, statement: 'Enunciado fictício de outro órgão.' },
  ]);
}
