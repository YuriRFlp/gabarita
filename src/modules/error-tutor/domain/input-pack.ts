import type { QuestionFormat, QuestionOption } from '@/modules/questions/domain';
import type { TutoringOutcome } from './candidates';

export const ERROR_TUTOR_SKILL = 'error-tutor';
/** Must match the version in the frontmatter of ai/skills/error-tutor/SKILL.md (CA-6). */
export const ERROR_TUTOR_SKILL_VERSION = '1.0.0';
export const ERROR_TUTORING_SCHEMA_VERSION = 1;

export type PackedTopic = {
  topicId: string;
  topicName: string;
  classifiedSubtopic: string | null;
  subtopics: ReadonlyArray<string>;
};

export type PackedQuestion = {
  /** 1-based order in the pack, the "Questão N" of the messages. */
  order: number;
  id: string;
  examBoard: string;
  agency: string | null;
  year: number | null;
  position: string | null;
  format: QuestionFormat;
  baseText: string | null;
  statement: string;
  options: ReadonlyArray<QuestionOption> | null;
  answerKey: string;
  outcome: TutoringOutcome;
  /** The letter (A–E, or C/E) the user marked; null for a blank. */
  answer: string | null;
  /** Paper file id and question number, only for the outdated snippet (CA-20); not packed. */
  sourceKey: string | null;
  number: number | null;
  topics: ReadonlyArray<PackedTopic>;
};

const TRUE_FALSE_LABELS: Readonly<Record<string, string>> = { C: 'Certo', E: 'Errado' };

function keyLabel(format: QuestionFormat, key: string): string {
  return format === 'true_false' ? (TRUE_FALSE_LABELS[key] ?? key) : key;
}

function userAnswer(question: PackedQuestion): string {
  switch (question.outcome) {
    case 'blank':
      return 'deixou em branco';
    case 'correct_guess':
      return 'acertou no chute';
    case 'correct_doubt':
      return 'acertou com dúvida';
    case 'wrong':
      return question.answer === null
        ? 'errou'
        : `marcou ${keyLabel(question.format, question.answer)}`;
  }
}

function orMissing(value: string | number | null): string {
  return value === null ? 'não informado' : String(value);
}

function topicLines(topic: PackedTopic): string[] {
  return [
    `- \`${topic.topicId}\` — ${topic.topicName}`,
    `  - Subtópico já classificado: ${topic.classifiedSubtopic ?? 'nenhum'}`,
    '  - Subtópicos válidos (use o nome exato):',
    ...topic.subtopics.map((name) => `    - ${name}`),
  ];
}

function questionSection(question: PackedQuestion): string {
  const lines = [
    `## Questão ${question.order}`,
    '',
    `- question_id: \`${question.id}\``,
    `- Banca: ${question.examBoard}`,
    `- Órgão: ${orMissing(question.agency)}`,
    `- Ano: ${orMissing(question.year)}`,
    `- Cargo: ${orMissing(question.position)}`,
    `- Formato: ${question.format === 'true_false' ? 'Certo/Errado' : 'Múltipla escolha'}`,
    `- Gabarito: ${keyLabel(question.format, question.answerKey)}`,
    `- Resposta do usuário: ${userAnswer(question)}`,
    '',
  ];
  if (question.baseText !== null) lines.push('### Texto-base', '', question.baseText, '');
  lines.push('### Enunciado', '', question.statement, '');
  if (question.options !== null) {
    lines.push('### Alternativas', '');
    for (const option of question.options) lines.push(`${option.letter}) ${option.text}`);
    lines.push('');
  }
  lines.push('### Assuntos', '', ...question.topics.flatMap(topicLines));
  return lines.join('\n');
}

const OUTPUT_FORMAT = `\`\`\`json
{
  "schema_version": ${ERROR_TUTORING_SCHEMA_VERSION},
  "items": [
    {
      "question_id": "<question_id da questão>",
      "why_correct": "<por que a resposta do gabarito está correta>",
      "options": [
        { "letter": "A", "verdict": "correct | wrong", "why": "<por quê>" }
      ],
      "true_false": { "key": "C | E", "exact_point": "<o ponto exato que torna o item certo ou errado>" },
      "sources": [{ "citation": "<norma, versão, artigo ou item>", "certainty": "confirmed | uncertain" }],
      "source_unknown": false,
      "outdated_suggestion": { "reason": "<motivo>", "replaced_by": "<norma que substitui>" },
      "cards": [
        {
          "topic_id": "<id de um assunto da questão>",
          "subtopic": "<nome exato de um subtópico desse assunto>",
          "front": "<pergunta curta, até 200 caracteres>",
          "back": "<resposta curta, até 400 caracteres>",
          "citation": "<a citation de uma das fontes do item, ou null>"
        }
      ]
    }
  ]
}
\`\`\`

- Múltipla escolha: \`options\` com todas as alternativas da questão e \`true_false\` null.
- Certo/Errado: \`true_false\` com o gabarito e \`options\` null.
- Sem fonte: \`sources\` vazio e \`source_unknown\` true. Nunca invente artigo.
- \`outdated_suggestion\` null quando a questão não parece desatualizada; quando parece, \`cards\` vazio.
- De 1 a 3 cartões por questão, uma ideia por cartão.`;

/** Deterministic text the user pastes into Claude with the error-tutor skill; no user data (CA-11). */
export function buildErrorTutoringInput(
  pack: ReadonlyArray<PackedQuestion>,
  skillVersion: string,
): string {
  const ordered = [...pack].sort((a, b) => a.order - b.order);
  return [
    '# Pacote do tutor de erros',
    '',
    `- Skill: ${ERROR_TUTOR_SKILL}`,
    `- Versão da skill: ${skillVersion}`,
    `- Questões: ${ordered.length}`,
    '',
    'Explique cada questão abaixo e responda só com o JSON do formato do fim deste pacote, um item por questão.',
    '',
    ...ordered.map((question) => `${questionSection(question)}\n`),
    '## Formato da saída',
    '',
    OUTPUT_FORMAT,
    '',
  ].join('\n');
}
