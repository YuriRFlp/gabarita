import type { GeneratedRequest, ImportContext, QuestionFormat } from './question-types';

export type PromptCatalog = ImportContext & {
  topicNames: ReadonlyMap<string, string>;
  knownAgencies: ReadonlyArray<string>;
};

const FORMAT_NAMES: Record<QuestionFormat, string> = {
  multiple_choice: 'múltipla escolha (A a E, ou A a D)',
  true_false: 'Certo/Errado (gabarito C ou E)',
};

const PAPER_EXAMPLE = {
  schema_version: 1,
  paper: {
    exam_board_id: 'fcc',
    agency: 'TRT-99',
    agency_kind: 'court',
    year: 2024,
    position: 'Analista Judiciário - Tecnologia da Informação',
    exam_id: null,
    source_url: 'https://exemplo.gov.br/prova.pdf',
    answer_key_status: 'final',
  },
  questions: [
    {
      number: 41,
      format: 'multiple_choice',
      base_text: null,
      statement: 'Em SQL, a cláusula que filtra grupos é',
      options: [
        { letter: 'A', text: 'WHERE' },
        { letter: 'B', text: 'HAVING' },
        { letter: 'C', text: 'ORDER BY' },
        { letter: 'D', text: 'GROUP BY' },
        { letter: 'E', text: 'DISTINCT' },
      ],
      answer_key: 'B',
      annulled: false,
      topics: [{ topic_id: 'banco_dados', subtopic: 'SQL' }],
      commentary_md: 'HAVING filtra grupos após o GROUP BY; WHERE filtra linhas antes.',
      outdated: null,
    },
  ],
  skipped: [{ number: 49, reason: 'figure', note: 'diagrama de rede' }],
};

const GENERATED_EXAMPLE = {
  schema_version: 1,
  questions: [
    {
      format: 'true_false',
      base_text: null,
      statement: 'Em SQL, a cláusula HAVING filtra linhas antes do agrupamento.',
      options: null,
      answer_key: 'E',
      topics: [{ topic_id: 'banco_dados', subtopic: 'SQL' }],
      commentary_md:
        'Errado: HAVING filtra grupos depois do GROUP BY; quem filtra linhas antes é o WHERE.',
    },
  ],
};

function technicalTopicLines(catalog: PromptCatalog): string[] {
  return catalog.topics
    .filter((topic) => topic.category === 'specific')
    .map((topic) => {
      const name = catalog.topicNames.get(topic.id) ?? topic.id;
      const subtopics = topic.subtopics.map((subtopic) => `"${subtopic.name}"`).join(', ');
      return `- \`${topic.id}\` (${name})${subtopics ? `: ${subtopics}` : ''}`;
    });
}

function boardLines(catalog: PromptCatalog): string[] {
  return catalog.examBoards.map(
    (board) => `- \`${board.id}\` (formato padrão: ${FORMAT_NAMES[board.defaultFormat]})`,
  );
}

function examLines(catalog: PromptCatalog): string[] {
  return catalog.exams.map(
    (exam) => `- \`${exam.id}\`: ${exam.court}, ${exam.year}, banca \`${exam.examBoardId}\``,
  );
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** Paper extraction prompt for the manual AI mode (SPEC-006 § 5.5, § 10; CA-13). */
export function buildPaperExtractionPrompt(catalog: PromptCatalog): string {
  const agencies =
    catalog.knownAgencies.length > 0
      ? catalog.knownAgencies.map((agency) => `- ${agency}`).join('\n')
      : '- (nenhum órgão importado ainda)';
  return [
    'Você vai extrair uma prova de concurso de Tecnologia da Informação para o banco de questões do Gabarita.',
    'Anexei o PDF do caderno de questões e o PDF do gabarito. Devolva **só o JSON**, sem texto antes ou depois.',
    '',
    '## Regras',
    '1. Copie o texto fiel da prova (texto-base, enunciado e alternativas), sem corrigir, resumir nem reescrever.',
    '2. Use o caderno cujo tipo corresponde ao gabarito informado; a ordem das questões muda entre tipos de caderno.',
    '3. Use o gabarito **definitivo** quando existir e marque `answer_key_status: "final"`. Se só houver o gabarito preliminar, use-o e marque `answer_key_status: "preliminary"`.',
    '4. Questão anulada: `annulled: true` e `answer_key: null`. Questão não anulada sempre tem gabarito.',
    '5. Questão que depende de figura, diagrama ou imagem: não a transcreva; liste-a em `skipped` com `reason: "figure"`.',
    '6. Questão de português, direito, legislação ou outro assunto geral: não a transcreva; liste-a em `skipped` com `reason: "general_topic"`.',
    '7. Toda questão da prova aparece em `questions` ou em `skipped`, com o número original; a numeração não precisa começar em 1.',
    '8. Classifique cada questão com 1 a 3 assuntos, usando **só** os ids de assunto técnico e os nomes de subtópico listados abaixo, escritos exatamente como aparecem. Sem subtópico adequado, use `subtopic: null`.',
    '9. Não importe prova de cargo fora de TI: se a prova não for de cargo de TI, responda só que ela está fora do escopo.',
    '10. `agency_kind`: `"court"` para órgão do Poder Judiciário (tribunais e conselhos como CNJ, CJF e CSJT); `"other"` para os demais (tribunal de contas é `"other"`).',
    '11. `exam_id`: o id do concurso abaixo, só se a prova for exatamente dele; senão, `null`.',
    '12. `agency`: se o órgão já existir na lista de órgãos usados, escreva igual.',
    '13. `outdated`: `null`, salvo se eu indicar no chat que a questão está desatualizada; nesse caso, `{ "reason": …, "replaced_by": …, "marked_on": "AAAA-MM-DD" }`.',
    '14. `commentary_md`: comentário curto em Markdown que justifique o gabarito, ou `null`.',
    '15. Todo campo é obrigatório; campo sem valor vai com `null`. Não acrescente campos.',
    '',
    '## Formato do JSON (exemplo fictício)',
    '```json',
    json(PAPER_EXAMPLE),
    '```',
    'Valores aceitos: `format` em `"multiple_choice"` ou `"true_false"`; `options: null` em Certo/Errado; `reason` em `"figure"`, `"general_topic"` ou `"other"`.',
    '',
    '## Assuntos técnicos (id: subtópicos)',
    ...technicalTopicLines(catalog),
    '',
    '## Bancas (`exam_board_id`)',
    ...boardLines(catalog),
    '',
    '## Concursos acompanhados (`exam_id`)',
    ...examLines(catalog),
    '',
    '## Órgãos já usados',
    agencies,
  ].join('\n');
}

/** Generated (original) questions prompt for a topic × board × format × quantity (CA-23). */
export function buildGeneratedQuestionsPrompt(
  catalog: PromptCatalog,
  request: GeneratedRequest,
): string {
  const topic = catalog.topics.find((candidate) => candidate.id === request.topicId);
  const topicName = catalog.topicNames.get(request.topicId) ?? request.topicId;
  const subtopic = topic?.subtopics.find((candidate) => candidate.id === request.subtopicId);
  const focus = subtopic
    ? `assunto \`${request.topicId}\` (${topicName}), subtópico "${subtopic.name}"`
    : `assunto \`${request.topicId}\` (${topicName}), qualquer subtópico`;
  return [
    `Crie ${request.quantity} questões **inéditas** de concurso de Tecnologia da Informação para tribunais.`,
    '',
    '## Pedido',
    `- Foco: ${focus}.`,
    `- Banca: \`${request.examBoardId}\`; imite o estilo dessa banca.`,
    `- Formato: ${FORMAT_NAMES[request.format]} (\`${request.format}\`).`,
    `- Quantidade: exatamente ${request.quantity}.`,
    '',
    '## Regras',
    '1. Questões originais: não copie nem parafraseie questões existentes de provas ou de plataformas de questões.',
    `2. Toda questão tem o assunto \`${request.topicId}\` entre os seus assuntos (1 a 3), usando só os ids e nomes de subtópico listados abaixo.`,
    '3. Toda questão tem gabarito e um comentário em Markdown (`commentary_md`) que justifique cada alternativa (ou o item, em Certo/Errado).',
    '4. Múltipla escolha: 5 alternativas de A a E, uma só correta. Certo/Errado: `options: null` e gabarito `"C"` ou `"E"`.',
    '5. Todo campo é obrigatório; campo sem valor vai com `null`. Não acrescente campos (nem `number`, `annulled` ou `paper`).',
    '6. Devolva **só o JSON**, sem texto antes ou depois.',
    '',
    '## Formato do JSON (exemplo fictício)',
    '```json',
    json(GENERATED_EXAMPLE),
    '```',
    '',
    '## Assuntos técnicos (id: subtópicos)',
    ...technicalTopicLines(catalog),
  ].join('\n');
}
