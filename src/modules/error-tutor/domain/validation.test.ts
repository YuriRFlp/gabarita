import { describe, expect, it } from 'vitest';
import {
  TUTOR_IDS,
  itemQ1,
  itemQ2,
  itemQ3,
  packedQ1,
  packedQ2,
  packedQ6,
  tutoringK1,
  tutoringPack,
} from '#factories/error-tutoring';
import {
  cardCheckKey,
  composeCardBack,
  composeOutdatedSnippet,
  subtopicKey,
  toConceptCardDrafts,
  validateErrorTutoring,
  type ErrorTutoring,
  type TutoringIssue,
  type ValidatedTutoring,
} from './validation';

function issuesOf(k: ErrorTutoring, pack = tutoringPack()): ReadonlyArray<TutoringIssue> {
  const result = validateErrorTutoring(k, pack);
  if (result.ok) throw new Error('expected issues');
  return result.issues;
}

function messagesOf(k: ErrorTutoring, pack = tutoringPack()): string[] {
  return issuesOf(k, pack).map((issue) => issue.message);
}

function validated(k = tutoringK1(), pack = tutoringPack()): ValidatedTutoring {
  const result = validateErrorTutoring(k, pack);
  if (!result.ok) throw new Error(result.issues.map((issue) => issue.message).join('\n'));
  return result.value;
}

describe('validateErrorTutoring — CA-2: items and questions of the pack', () => {
  it('accepts K1', () => {
    expect(validateErrorTutoring(tutoringK1(), tutoringPack()).ok).toBe(true);
  });

  it('rejects a question_id outside the pack', () => {
    const outside = '99999999-9999-4999-8999-999999999999';
    expect(
      messagesOf(tutoringK1([itemQ1(), itemQ2(), itemQ3(), itemQ1({ question_id: outside })])),
    ).toEqual([`Item 4: a questão \`${outside}\` não está no pacote.`]);
  });

  it('rejects a repeated question_id', () => {
    expect(messagesOf(tutoringK1([itemQ1(), itemQ2(), itemQ3(), itemQ2()]))).toEqual([
      'Questão 2: aparece em mais de um item.',
    ]);
  });

  it('rejects a question of the pack without an item', () => {
    expect(messagesOf(tutoringK1([itemQ1(), itemQ3()]))).toEqual([
      'Questão 2: falta o item com a explicação.',
    ]);
  });

  it('returns every issue in pack order, not only the first', () => {
    const k = tutoringK1([itemQ3({ cards: itemQ1().cards }), itemQ1({ options: null })]);
    expect(issuesOf(k).map((issue) => issue.order)).toEqual([1, 2, 3, 3, 3, 3]);
  });
});

describe('validateErrorTutoring — CA-2: multiple choice', () => {
  it('rejects options null', () => {
    expect(messagesOf(tutoringK1([itemQ1({ options: null }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: falta a explicação de cada alternativa (`options`).',
    ]);
  });

  it('rejects options without every letter of the question', () => {
    const options = itemQ1().options?.filter((option) => option.letter === 'C') ?? null;
    expect(messagesOf(tutoringK1([itemQ1({ options }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: falta a explicação das alternativas A, B e D.',
    ]);
  });

  it('rejects a single missing letter', () => {
    const options = itemQ1().options?.filter((option) => option.letter !== 'D') ?? null;
    expect(messagesOf(tutoringK1([itemQ1({ options }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: falta a explicação da alternativa D.',
    ]);
  });

  it('rejects a letter the question does not have', () => {
    const options = [
      ...(itemQ1().options ?? []),
      { letter: 'E' as const, verdict: 'wrong' as const, why: 'Não existe.' },
    ];
    expect(messagesOf(tutoringK1([itemQ1({ options }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: a alternativa E não existe nesta questão.',
    ]);
  });

  it('rejects a repeated letter', () => {
    const options = [
      ...(itemQ1().options ?? []),
      { letter: 'A' as const, verdict: 'wrong' as const, why: 'De novo.' },
    ];
    expect(messagesOf(tutoringK1([itemQ1({ options }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: a alternativa A aparece mais de uma vez.',
    ]);
  });

  it('rejects the key marked as wrong', () => {
    const options =
      itemQ1().options?.map((option) =>
        option.letter === 'C' ? { ...option, verdict: 'wrong' as const } : option,
      ) ?? null;
    expect(messagesOf(tutoringK1([itemQ1({ options }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: a alternativa C é a correta pelo gabarito, mas veio como errada.',
    ]);
  });

  it('rejects another option marked as correct', () => {
    const options =
      itemQ1().options?.map((option) =>
        option.letter === 'B' ? { ...option, verdict: 'correct' as const } : option,
      ) ?? null;
    expect(messagesOf(tutoringK1([itemQ1({ options }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: a alternativa B veio como correta, mas o gabarito é C.',
    ]);
  });

  it('rejects true_false filled', () => {
    const k = tutoringK1([
      itemQ1({ true_false: { key: 'C', exact_point: 'Não se aplica.' } }),
      itemQ2(),
      itemQ3(),
    ]);
    expect(messagesOf(k)).toEqual([
      'Questão 1: múltipla escolha não leva `true_false` (use null).',
    ]);
  });
});

describe('validateErrorTutoring — CA-2: Certo/Errado', () => {
  it('rejects true_false null', () => {
    expect(messagesOf(tutoringK1([itemQ1(), itemQ2({ true_false: null }), itemQ3()]))).toEqual([
      'Questão 2: falta o ponto exato do item (`true_false`).',
    ]);
  });

  it('rejects options filled', () => {
    const k = tutoringK1([itemQ1(), itemQ2({ options: itemQ1().options }), itemQ3()]);
    expect(messagesOf(k)).toEqual(['Questão 2: Certo/Errado não leva `options` (use null).']);
  });

  it('rejects a key different from the answer key', () => {
    const k = tutoringK1([
      itemQ1(),
      itemQ2({ true_false: { key: 'E', exact_point: 'Ponto.' } }),
      itemQ3(),
    ]);
    expect(messagesOf(k)).toEqual([
      'Questão 2: o gabarito informado em `true_false.key` é E, mas o da questão é C.',
    ]);
  });
});

describe('validateErrorTutoring — CA-2: cards and the outdated suggestion', () => {
  it('rejects a card whose topic is not a topic of the question', () => {
    const card = { ...itemQ1().cards[0]!, topic_id: 'seg_gestao' };
    expect(messagesOf(tutoringK1([itemQ1({ cards: [card] }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: o cartão 1 usa o assunto `seg_gestao`, que não é desta questão. Válidos: banco_dados.',
    ]);
  });

  it('rejects a subtopic that does not exist in the topic', () => {
    const card = { ...itemQ1().cards[0]!, subtopic: 'X' };
    expect(messagesOf(tutoringK1([itemQ1({ cards: [card] }), itemQ2(), itemQ3()]))).toEqual([
      "Questão 1: o subtópico 'X' não existe em Banco de dados. Válidos: Normalização; SQL; Transações.",
    ]);
  });

  it('rejects an item with an outdated suggestion and cards', () => {
    const k = tutoringK1([
      itemQ1(),
      itemQ2(),
      itemQ3({
        cards: itemQ2().cards.map((card) => ({
          ...card,
          topic_id: 'governanca_ti',
          subtopic: 'Frameworks',
          citation: null,
        })),
      }),
    ]);
    expect(messagesOf(k)).toEqual(['Questão 3: sugerida como desatualizada; não gere cartões.']);
  });

  it('rejects an item without an outdated suggestion and without cards', () => {
    expect(messagesOf(tutoringK1([itemQ1(), itemQ2({ cards: [] }), itemQ3()]))).toEqual([
      'Questão 2: gere de 1 a 3 cartões ou sugira a questão como desatualizada.',
    ]);
  });
});

describe('validateErrorTutoring — CA-3: sources and citations', () => {
  it('rejects empty sources without source_unknown', () => {
    const k = tutoringK1([itemQ1(), itemQ2(), itemQ3({ source_unknown: false })]);
    expect(messagesOf(k)).toEqual(['Questão 3: sem fontes, `source_unknown` precisa ser true.']);
  });

  it('rejects sources with source_unknown', () => {
    const k = tutoringK1([itemQ1({ source_unknown: true }), itemQ2(), itemQ3()]);
    expect(messagesOf(k)).toEqual(['Questão 1: com fontes, `source_unknown` precisa ser false.']);
  });

  it('accepts a card citation equal to a source citation up to the spaces at the ends', () => {
    const card = { ...itemQ1().cards[0]!, citation: '  Livro Fictício de Bancos, cap. 3 ' };
    const k = tutoringK1([itemQ1({ cards: [card] }), itemQ2(), itemQ3()]);
    expect(validateErrorTutoring(k, tutoringPack()).ok).toBe(true);
  });

  it('accepts a card without citation', () => {
    const card = { ...itemQ1().cards[0]!, citation: null };
    const k = tutoringK1([itemQ1({ cards: [card] }), itemQ2(), itemQ3()]);
    expect(validateErrorTutoring(k, tutoringPack()).ok).toBe(true);
  });

  it('rejects a card citing a source that is not among the sources of its item', () => {
    const card = { ...itemQ1().cards[0]!, citation: 'Norma Fictícia NF 2:2022, 5.15' };
    expect(messagesOf(tutoringK1([itemQ1({ cards: [card] }), itemQ2(), itemQ3()]))).toEqual([
      'Questão 1: o cartão 1 cita uma fonte que não está em `sources`.',
    ]);
  });
});

describe('validateErrorTutoring — the validated tutoring', () => {
  it('keeps the pack order whatever the order of the items', () => {
    const v = validated(tutoringK1([itemQ3(), itemQ1(), itemQ2()]));
    expect(v.items.map((item) => item.order)).toEqual([1, 2, 3]);
  });

  it('numbers the cards from 1 and resolves the certainty of their citation', () => {
    const [q1, q2] = validated().items;
    expect(q1?.cards.map((card) => [card.index, card.citation])).toEqual([
      [1, { text: 'Livro Fictício de Bancos, cap. 3', certainty: 'confirmed' }],
      [2, null],
    ]);
    expect(q2?.cards[0]?.citation).toEqual({
      text: 'Norma Fictícia NF 2:2022, 5.15',
      certainty: 'uncertain',
    });
  });

  it('carries the outdated suggestion without cards', () => {
    const q3 = validated().items[2];
    expect(q3?.outdated).toEqual({
      reason: 'A NF 1:2010 foi revista e mudou os processos.',
      replacedBy: 'NF 1:2019',
    });
    expect(q3?.cards).toEqual([]);
  });

  it('treats a citation repeated with different certainties as uncertain', () => {
    const sources = [
      { citation: 'Livro Fictício de Bancos, cap. 3', certainty: 'confirmed' as const },
      { citation: 'Livro Fictício de Bancos, cap. 3', certainty: 'uncertain' as const },
    ];
    const v = validated(tutoringK1([itemQ1({ sources }), itemQ2(), itemQ3()]));
    expect(v.items[0]?.cards[0]?.citation?.certainty).toBe('uncertain');
  });
});

const SUBTOPICS = new Map([
  [subtopicKey('banco_dados', 'Normalização'), 'sub-normalization'],
  [subtopicKey('seg_gestao', 'Controle de acesso'), 'sub-access-control'],
  [subtopicKey('pdpj_stack', 'Java'), 'sub-java-pdpj'],
  [subtopicKey('linguagens_poo', 'Java'), 'sub-java-poo'],
]);

function allChecked(v: ValidatedTutoring): Set<string> {
  return new Set(
    v.items.flatMap((item) => item.cards.map((card) => cardCheckKey(item.questionId, card.index))),
  );
}

describe('toConceptCardDrafts — CA-4', () => {
  it('resolves the subtopic by topic and name, never by the name alone', () => {
    const item = itemQ1({
      question_id: TUTOR_IDS.q6,
      options: [
        { letter: 'A', verdict: 'wrong', why: 'static não impede herança.' },
        { letter: 'B', verdict: 'correct', why: 'final impede herança.' },
        { letter: 'C', verdict: 'wrong', why: 'abstract pede herança.' },
        { letter: 'D', verdict: 'wrong', why: 'private não se aplica a classe de topo.' },
      ],
      cards: [
        {
          topic_id: 'linguagens_poo',
          subtopic: 'Java',
          front: 'Qual palavra-chave impede herança em Java?',
          back: 'final.',
          citation: null,
        },
      ],
    });
    const v = validated(tutoringK1([item]), [packedQ6()]);
    expect(toConceptCardDrafts(v, SUBTOPICS, allChecked(v))).toEqual([
      {
        subtopicId: 'sub-java-poo',
        front: 'Qual palavra-chave impede herança em Java?',
        back: 'final. (Fonte não confirmada)',
        source: 'ai_manual',
      },
    ]);
  });

  it('builds the drafts of K1 in pack and card order, with the source at the end of the back', () => {
    const v = validated();
    expect(toConceptCardDrafts(v, SUBTOPICS, allChecked(v))).toEqual([
      {
        subtopicId: 'sub-normalization',
        front: 'Qual forma normal elimina dependências parciais?',
        back: 'A segunda forma normal (2FN). (Fonte: Livro Fictício de Bancos, cap. 3)',
        source: 'ai_manual',
      },
      {
        subtopicId: 'sub-normalization',
        front: 'O que exige a primeira forma normal?',
        back: 'Atributos atômicos. (Fonte não confirmada)',
        source: 'ai_manual',
      },
      {
        subtopicId: 'sub-access-control',
        front: 'O que diz o princípio do menor privilégio?',
        back: 'Conceder só o acesso necessário à função. (Fonte não confirmada: Norma Fictícia NF 2:2022, 5.15)',
        source: 'ai_manual',
      },
    ]);
  });

  it('keeps only the checked cards (Q12)', () => {
    const v = validated();
    const checked = new Set([cardCheckKey(TUTOR_IDS.q1, 2), cardCheckKey(TUTOR_IDS.q2, 1)]);
    expect(toConceptCardDrafts(v, SUBTOPICS, checked).map((draft) => draft.front)).toEqual([
      'O que exige a primeira forma normal?',
      'O que diz o princípio do menor privilégio?',
    ]);
  });

  it('creates no card for the question with an outdated suggestion', () => {
    const v = validated(tutoringK1([itemQ3()]), [{ ...tutoringPack()[2]!, order: 1 }]);
    expect(toConceptCardDrafts(v, SUBTOPICS, allChecked(v))).toEqual([]);
  });

  it('keeps the front unchanged', () => {
    const v = validated();
    expect(toConceptCardDrafts(v, SUBTOPICS, allChecked(v))[0]?.front).toBe(
      itemQ1().cards[0]?.front,
    );
  });

  it('throws when a validated subtopic is missing from the index', () => {
    const v = validated();
    expect(() => toConceptCardDrafts(v, new Map(), allChecked(v))).toThrow(/unknown subtopic/);
  });
});

describe('composeCardBack — CA-4', () => {
  it('appends a confirmed source', () => {
    expect(
      composeCardBack({
        back: 'Texto.',
        citation: { text: 'ISO/IEC 27002:2022, 5.15', certainty: 'confirmed' },
      }),
    ).toBe('Texto. (Fonte: ISO/IEC 27002:2022, 5.15)');
  });

  it('appends an uncertain source', () => {
    expect(
      composeCardBack({
        back: 'Texto.',
        citation: { text: 'ISO/IEC 27002:2022, 5.15', certainty: 'uncertain' },
      }),
    ).toBe('Texto. (Fonte não confirmada: ISO/IEC 27002:2022, 5.15)');
  });

  it('appends the missing source', () => {
    expect(composeCardBack({ back: 'Texto.', citation: null })).toBe(
      'Texto. (Fonte não confirmada)',
    );
  });
});

describe('composeOutdatedSnippet — CA-20', () => {
  const outdated = { reason: 'Norma revista.', replacedBy: 'NF 1:2019' };

  it('writes the paper key, the number and the mark dated today in Brasília', () => {
    const snippet = composeOutdatedSnippet(
      { sourceKey: 'banca-ficticia-2015-analista', number: 40 },
      outdated,
      new Date('2027-03-11T02:30:00Z'),
    );
    expect(JSON.parse(snippet ?? 'null')).toEqual({
      source_key: 'banca-ficticia-2015-analista',
      number: 40,
      outdated: { reason: 'Norma revista.', replaced_by: 'NF 1:2019', marked_on: '2027-03-10' },
    });
  });

  it('dates the mark on the next day from midnight in Brasília', () => {
    const snippet = composeOutdatedSnippet(
      { sourceKey: 'banca-ficticia-2015-analista', number: 40 },
      outdated,
      new Date('2027-03-11T03:00:00Z'),
    );
    expect(snippet).toContain('"marked_on": "2027-03-11"');
  });

  it('returns null for a question without a paper', () => {
    expect(
      composeOutdatedSnippet(packedQ2(), outdated, new Date('2027-03-10T15:00:00Z')),
    ).toBeNull();
  });

  it('returns null without the question number', () => {
    expect(
      composeOutdatedSnippet(
        packedQ1({ number: null }),
        outdated,
        new Date('2027-03-10T15:00:00Z'),
      ),
    ).toBeNull();
  });
});
