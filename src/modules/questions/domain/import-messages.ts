import type {
  FieldLocation,
  ImportIssue,
  ImportWarning,
  OutdatedMarkIssue,
} from './question-types';

export const MAX_SHOWN_ISSUES = 20;

const ROOT_FIELDS: Record<string, string> = {
  schema_version: 'a versão do esquema (`schema_version`)',
  paper: 'os dados da prova',
  questions: 'a lista de questões',
  skipped: 'a lista de questões puladas',
};

const PAPER_FIELDS: Record<string, string> = {
  exam_board_id: 'a banca',
  agency: 'o órgão',
  agency_kind: 'o tipo do órgão',
  year: 'o ano',
  position: 'o cargo',
  exam_id: 'o concurso',
  source_url: 'o link oficial (https)',
  answer_key_status: 'o estado do gabarito',
};

const QUESTION_FIELDS: Record<string, string> = {
  number: 'o número',
  format: 'o formato',
  base_text: 'o texto-base',
  statement: 'o enunciado',
  options: 'as alternativas',
  'options.letter': 'a letra de uma alternativa',
  'options.text': 'o texto de uma alternativa',
  answer_key: 'o gabarito',
  annulled: 'a marca de anulada',
  topics: 'os assuntos',
  'topics.topic_id': 'o assunto',
  'topics.subtopic': 'o subtópico',
  commentary_md: 'o comentário',
  outdated: 'a marca de desatualizada',
  'outdated.reason': 'o motivo da desatualização',
  'outdated.replaced_by': 'a norma que substitui',
  'outdated.marked_on': 'a data da desatualização',
};

const SKIPPED_FIELDS: Record<string, string> = {
  number: 'o número',
  reason: 'o motivo',
  note: 'a observação',
};

function fieldLabel(location: FieldLocation, field: string): string {
  const labels =
    location.scope === 'root'
      ? ROOT_FIELDS
      : location.scope === 'paper'
        ? PAPER_FIELDS
        : location.scope === 'question'
          ? QUESTION_FIELDS
          : SKIPPED_FIELDS;
  if (field === '') return location.scope === 'root' ? 'o JSON' : 'o item inteiro';
  return labels[field] ?? `o campo \`${field}\``;
}

function questionLabel(index: number, questionNumber: number | null): string {
  return questionNumber === null ? `Questão na posição ${index + 1}` : `Questão ${questionNumber}`;
}

function prefix(location: FieldLocation): string {
  switch (location.scope) {
    case 'root':
      return '';
    case 'paper':
      return 'Prova: ';
    case 'question':
      return `${questionLabel(location.index, location.questionNumber)}: `;
    case 'skipped':
      return location.questionNumber === null
        ? `Questão pulada na posição ${location.index + 1}: `
        : `Questão pulada ${location.questionNumber}: `;
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function withPrefix(location: FieldLocation, text: string): string {
  const head = prefix(location);
  return head === '' ? capitalize(text) : `${head}${text}`;
}

function listNumbers(numbers: ReadonlyArray<number>): string {
  if (numbers.length <= 1) return numbers.join('');
  return `${numbers.slice(0, -1).join(', ')} e ${numbers[numbers.length - 1]}`;
}

const OUTDATED_PROBLEMS: Record<OutdatedMarkIssue, string> = {
  reason_length: 'o motivo da desatualização deve ter de 1 a 500 caracteres',
  replaced_by_length: 'a norma que substitui deve ter de 1 a 200 caracteres',
  future_date: 'a data da desatualização está no futuro',
  date_too_old: 'a data da desatualização é anterior a 01/01/2000',
};

function bytesLabel(bytes: number): string {
  return bytes % 1_000_000 === 0 ? `${bytes / 1_000_000} MB` : `${bytes} bytes`;
}

export function describeIssue(issue: ImportIssue): string {
  const question = 'index' in issue ? questionLabel(issue.index, issue.questionNumber) : '';
  switch (issue.kind) {
    case 'response_too_large':
      return `A resposta colada passa de ${bytesLabel(issue.maxBytes)}; divida a prova e tente de novo.`;
    case 'invalid_json':
      return issue.position === null
        ? 'A resposta colada não é um JSON válido.'
        : `A resposta colada não é um JSON válido (erro na posição ${issue.position}).`;
    case 'missing_field':
      return withPrefix(issue.location, `falta ${fieldLabel(issue.location, issue.field)}`);
    case 'invalid_field':
      return withPrefix(
        issue.location,
        `valor inválido para ${fieldLabel(issue.location, issue.field)}`,
      );
    case 'unexpected_field':
      return withPrefix(issue.location, `campo não esperado \`${issue.key}\``);
    case 'question_count_limit':
      return `O JSON precisa ter de ${issue.min} a ${issue.max} questões.`;
    case 'options_shape':
      return issue.format === 'true_false'
        ? `${question}: Certo/Errado não leva alternativas (\`options\` deve ser null).`
        : `${question}: múltipla escolha precisa de 4 ou 5 alternativas, com letras em sequência a partir de A.`;
    case 'answer_key_format':
      return issue.format === 'true_false'
        ? `${question}: em Certo/Errado o gabarito é C ou E.`
        : `${question}: o gabarito não é uma das letras das alternativas.`;
    case 'annulled_with_key':
      return `${question}: questão anulada não leva gabarito.`;
    case 'missing_key':
      return `${question}: falta o gabarito (só a questão anulada fica sem gabarito).`;
    case 'numbering_gap':
      return issue.missing.length > 1
        ? `A numeração tem lacuna: faltam as questões ${listNumbers(issue.missing)}.`
        : `A numeração tem lacuna: falta a questão ${listNumbers(issue.missing)}.`;
    case 'numbering_repeated':
      return `Número repetido entre questões e puladas: ${listNumbers(issue.repeated)}.`;
    case 'count_mismatch':
      return `A prova tem ${issue.expected} questões; o JSON tem ${issue.found}.`;
    case 'unknown_topic':
      return `${question}: o assunto \`${issue.topicId}\` não existe na taxonomia.`;
    case 'general_topic':
      return `${question}: assunto geral fica fora do banco nesta versão; liste a questão em \`skipped\` com motivo \`general_topic\`.`;
    case 'unknown_subtopic':
      return `${question}: o subtópico "${issue.name}" não existe em \`${issue.topicId}\`; use um destes: ${issue.valid.join('; ')}.`;
    case 'repeated_topic':
      return `${question}: assunto repetido na mesma questão.`;
    case 'topic_count':
      return `${question}: informe de 1 a 3 assuntos.`;
    case 'unknown_exam_board':
      return 'Prova: a banca informada não existe.';
    case 'unknown_exam':
      return 'Prova: o concurso informado não existe.';
    case 'exam_mismatch':
      return 'Prova: a banca ou o ano do concurso vinculado diferem dos da prova.';
    case 'exam_requires_court':
      return 'Prova: só prova de tribunal pode ser vinculada a um concurso.';
    case 'duplicate_in_batch':
      return `As questões ${listNumbers(issue.numbers)} têm o mesmo conteúdo.`;
    case 'generated_mismatch':
      return issue.field === 'format'
        ? `${question}: o formato difere do pedido.`
        : `${question}: não traz o assunto pedido entre os seus assuntos.`;
    case 'generated_count':
      return `Foram pedidas ${issue.expected} questões; o JSON tem ${issue.found}.`;
    case 'outdated_mark':
      return `${question}: ${OUTDATED_PROBLEMS[issue.problem]}.`;
  }
}

/** Keeps the given order (the JSON order) and cuts at MAX_SHOWN_ISSUES (CA-12). */
export function describeIssues(issues: ReadonlyArray<ImportIssue>): {
  lines: ReadonlyArray<string>;
  hidden: number;
} {
  return {
    lines: issues.slice(0, MAX_SHOWN_ISSUES).map(describeIssue),
    hidden: Math.max(0, issues.length - MAX_SHOWN_ISSUES),
  };
}

export function hiddenIssuesSummary(hidden: number): string {
  return hidden === 1 ? 'e mais 1 problema' : `e mais ${hidden} problemas`;
}

export function describeWarning(warning: ImportWarning): string {
  switch (warning.kind) {
    case 'format_differs_from_board':
      return `${questionLabel(warning.index, warning.questionNumber)}: formato diferente do padrão da banca.`;
    case 'no_subtopic':
      return `${questionLabel(warning.index, warning.questionNumber)}: sem subtópico.`;
    case 'possible_exam':
      return `Vincular ao concurso ${warning.court} ${warning.year}?`;
  }
}
