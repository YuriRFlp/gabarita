import { calendarDate } from '@/modules/questions/domain';
import type { ConceptCardDraft } from '@/modules/review/domain';
import type { PackedQuestion } from './input-pack';

export type SourceCertainty = 'confirmed' | 'uncertain';

/** The pasted JSON after errorTutoringSchema; keys mirror it. */
export type ErrorTutoring = {
  schema_version: 1;
  items: ReadonlyArray<ErrorTutoringItem>;
};
export type ErrorTutoringItem = {
  question_id: string;
  why_correct: string;
  options: ReadonlyArray<{
    letter: 'A' | 'B' | 'C' | 'D' | 'E';
    verdict: 'correct' | 'wrong';
    why: string;
  }> | null;
  true_false: { key: 'C' | 'E'; exact_point: string } | null;
  sources: ReadonlyArray<{ citation: string; certainty: SourceCertainty }>;
  source_unknown: boolean;
  outdated_suggestion: { reason: string; replaced_by: string } | null;
  cards: ReadonlyArray<{
    topic_id: string;
    subtopic: string;
    front: string;
    back: string;
    citation: string | null;
  }>;
};

/** order: the "Questão N" of the pack; null when the item names no question of the pack. */
export type TutoringIssue = { order: number | null; message: string };

export type SubtopicIndex = ReadonlyMap<string, string>;

export type CardCitation = { text: string; certainty: SourceCertainty };

export type ValidatedCard = {
  /** 1-based position of the card in its item; the checkbox key is `${questionId}:${index}`. */
  index: number;
  front: string;
  back: string;
  topicId: string;
  subtopic: string;
  citation: CardCitation | null;
};

export type ValidatedItem = {
  questionId: string;
  order: number;
  format: PackedQuestion['format'];
  answerKey: string;
  whyCorrect: string;
  options: ErrorTutoringItem['options'];
  exactPoint: string | null;
  sources: ReadonlyArray<CardCitation>;
  sourceUnknown: boolean;
  cards: ReadonlyArray<ValidatedCard>;
  outdated: { reason: string; replacedBy: string } | null;
};

export type ValidatedTutoring = { items: ReadonlyArray<ValidatedItem> };

/** Key of SubtopicIndex: a subtopic name is unique only within its topic (D-9). */
export function subtopicKey(topicId: string, name: string): string {
  return `${topicId}\u0000${name}`;
}

export function cardCheckKey(questionId: string, index: number): string {
  return `${questionId}:${index}`;
}

function listLetters(letters: ReadonlyArray<string>): string {
  if (letters.length <= 1) return letters.join('');
  return `${letters.slice(0, -1).join(', ')} e ${letters[letters.length - 1]}`;
}

function checkMultipleChoice(
  item: ErrorTutoringItem,
  question: PackedQuestion,
  report: (message: string) => void,
): void {
  if (item.true_false !== null) report('múltipla escolha não leva `true_false` (use null).');
  if (item.options === null) {
    report('falta a explicação de cada alternativa (`options`).');
    return;
  }
  const letters = (question.options ?? []).map((option) => option.letter);
  const given = new Set<string>(item.options.map((option) => option.letter));
  const missing = letters.filter((letter) => !given.has(letter));
  if (missing.length > 0) {
    report(
      missing.length === 1
        ? `falta a explicação da alternativa ${missing[0]}.`
        : `falta a explicação das alternativas ${listLetters(missing)}.`,
    );
  }
  const seen = new Set<string>();
  for (const option of item.options) {
    if (!letters.includes(option.letter)) {
      report(`a alternativa ${option.letter} não existe nesta questão.`);
      continue;
    }
    if (seen.has(option.letter)) {
      report(`a alternativa ${option.letter} aparece mais de uma vez.`);
      continue;
    }
    seen.add(option.letter);
    if (option.letter === question.answerKey && option.verdict !== 'correct') {
      report(`a alternativa ${option.letter} é a correta pelo gabarito, mas veio como errada.`);
    } else if (option.letter !== question.answerKey && option.verdict === 'correct') {
      report(
        `a alternativa ${option.letter} veio como correta, mas o gabarito é ${question.answerKey}.`,
      );
    }
  }
}

function checkTrueFalse(
  item: ErrorTutoringItem,
  question: PackedQuestion,
  report: (message: string) => void,
): void {
  if (item.options !== null) report('Certo/Errado não leva `options` (use null).');
  if (item.true_false === null) {
    report('falta o ponto exato do item (`true_false`).');
  } else if (item.true_false.key !== question.answerKey) {
    report(
      `o gabarito informado em \`true_false.key\` é ${item.true_false.key}, mas o da questão é ${question.answerKey}.`,
    );
  }
}

function checkSources(item: ErrorTutoringItem, report: (message: string) => void): void {
  if (item.sources.length === 0 && !item.source_unknown) {
    report('sem fontes, `source_unknown` precisa ser true.');
  }
  if (item.sources.length > 0 && item.source_unknown) {
    report('com fontes, `source_unknown` precisa ser false.');
  }
}

function findCitation(item: ErrorTutoringItem, citation: string | null): CardCitation | null {
  if (citation === null) return null;
  const matches = item.sources.filter((source) => source.citation.trim() === citation.trim());
  if (matches.length === 0) return null;
  const certainty = matches.every((source) => source.certainty === 'confirmed')
    ? 'confirmed'
    : 'uncertain';
  return { text: citation.trim(), certainty };
}

function checkCards(
  item: ErrorTutoringItem,
  question: PackedQuestion,
  report: (message: string) => void,
): void {
  if (item.outdated_suggestion !== null && item.cards.length > 0) {
    report('sugerida como desatualizada; não gere cartões.');
  }
  if (item.outdated_suggestion === null && item.cards.length === 0) {
    report('gere de 1 a 3 cartões ou sugira a questão como desatualizada.');
  }
  item.cards.forEach((card, position) => {
    const label = `o cartão ${position + 1}`;
    const topic = question.topics.find((candidate) => candidate.topicId === card.topic_id);
    if (topic === undefined) {
      const valid = question.topics.map((candidate) => candidate.topicId).join('; ');
      report(
        `${label} usa o assunto \`${card.topic_id}\`, que não é desta questão. Válidos: ${valid}.`,
      );
    } else if (!topic.subtopics.includes(card.subtopic)) {
      report(
        `o subtópico '${card.subtopic}' não existe em ${topic.topicName}. Válidos: ${topic.subtopics.join('; ')}.`,
      );
    }
    if (card.citation !== null && findCitation(item, card.citation) === null) {
      report(`${label} cita uma fonte que não está em \`sources\`.`);
    }
  });
}

function checkItem(item: ErrorTutoringItem, question: PackedQuestion): TutoringIssue[] {
  const issues: TutoringIssue[] = [];
  const report = (message: string) => {
    issues.push({ order: question.order, message: `Questão ${question.order}: ${message}` });
  };
  if (question.format === 'multiple_choice') checkMultipleChoice(item, question, report);
  else checkTrueFalse(item, question, report);
  checkSources(item, report);
  checkCards(item, question, report);
  return issues;
}

function toValidatedItem(item: ErrorTutoringItem, question: PackedQuestion): ValidatedItem {
  const outdated = item.outdated_suggestion;
  return {
    questionId: question.id,
    order: question.order,
    format: question.format,
    answerKey: question.answerKey,
    whyCorrect: item.why_correct.trim(),
    options: item.options,
    exactPoint: item.true_false?.exact_point.trim() ?? null,
    sources: item.sources.map((source) => ({
      text: source.citation.trim(),
      certainty: source.certainty,
    })),
    sourceUnknown: item.source_unknown,
    cards: item.cards.map((card, position) => ({
      index: position + 1,
      front: card.front.trim(),
      back: card.back.trim(),
      topicId: card.topic_id,
      subtopic: card.subtopic,
      citation: findCitation(item, card.citation),
    })),
    outdated: outdated && {
      reason: outdated.reason.trim(),
      replacedBy: outdated.replaced_by.trim(),
    },
  };
}

/** Coherence of the pasted tutoring with the pack it answers (CA-2, CA-3); all issues, pack order. */
export function validateErrorTutoring(
  k: ErrorTutoring,
  pack: ReadonlyArray<PackedQuestion>,
): { ok: true; value: ValidatedTutoring } | { ok: false; issues: ReadonlyArray<TutoringIssue> } {
  const byId = new Map(pack.map((question) => [question.id, question]));
  const answered = new Map<string, ErrorTutoringItem>();
  const issues: TutoringIssue[] = [];
  k.items.forEach((item, position) => {
    const question = byId.get(item.question_id);
    if (question === undefined) {
      issues.push({
        order: null,
        message: `Item ${position + 1}: a questão \`${item.question_id}\` não está no pacote.`,
      });
      return;
    }
    if (answered.has(question.id)) {
      issues.push({
        order: question.order,
        message: `Questão ${question.order}: aparece em mais de um item.`,
      });
      return;
    }
    answered.set(question.id, item);
    issues.push(...checkItem(item, question));
  });
  for (const question of pack) {
    if (!answered.has(question.id)) {
      issues.push({
        order: question.order,
        message: `Questão ${question.order}: falta o item com a explicação.`,
      });
    }
  }
  if (issues.length > 0) {
    const rank = (issue: TutoringIssue) => issue.order ?? 0;
    return { ok: false, issues: issues.sort((a, b) => rank(a) - rank(b)) };
  }
  const items = [...pack]
    .sort((a, b) => a.order - b.order)
    .flatMap((question) => {
      const item = answered.get(question.id);
      return item === undefined ? [] : [toValidatedItem(item, question)];
    });
  return { ok: true, value: { items } };
}

/** Back of the card with its source on the same line (Q4, Q6). */
export function composeCardBack(card: Pick<ValidatedCard, 'back' | 'citation'>): string {
  if (card.citation === null) return `${card.back} (Fonte não confirmada)`;
  return card.citation.certainty === 'confirmed'
    ? `${card.back} (Fonte: ${card.citation.text})`
    : `${card.back} (Fonte não confirmada: ${card.citation.text})`;
}

/**
 * Only the checked cards (`cardCheckKey`), in pack order then card order, so created_at keeps that
 * order in the queue. Throws when a validated subtopic is missing from the index: the pack and the
 * index are read from the same seed, so a miss is unexpected.
 */
export function toConceptCardDrafts(
  v: ValidatedTutoring,
  subtopics: SubtopicIndex,
  checked: ReadonlySet<string>,
): ReadonlyArray<ConceptCardDraft> {
  return v.items.flatMap((item) =>
    item.cards
      .filter((card) => checked.has(cardCheckKey(item.questionId, card.index)))
      .map((card): ConceptCardDraft => {
        const subtopicId = subtopics.get(subtopicKey(card.topicId, card.subtopic));
        if (subtopicId === undefined) {
          throw new Error(`toConceptCardDrafts: unknown subtopic in topic ${card.topicId}`);
        }
        return { subtopicId, front: card.front, back: composeCardBack(card), source: 'ai_manual' };
      }),
  );
}

/**
 * JSON for the owner to paste into the paper file (Q7); null without a paper. marked_on is today in
 * America/Sao_Paulo, the calendar of the paper files (SPEC-022).
 */
export function composeOutdatedSnippet(
  q: Pick<PackedQuestion, 'sourceKey' | 'number'>,
  outdated: { reason: string; replacedBy: string },
  now: Date,
): string | null {
  if (q.sourceKey === null || q.number === null) return null;
  return JSON.stringify(
    {
      source_key: q.sourceKey,
      number: q.number,
      outdated: {
        reason: outdated.reason,
        replaced_by: outdated.replacedBy,
        marked_on: calendarDate(now),
      },
    },
    null,
    2,
  );
}
