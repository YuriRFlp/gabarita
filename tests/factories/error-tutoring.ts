// Fictitious questions and tutoring output for SPEC-018 (Q1 to Q6, K1). No real exam text.
import type {
  ErrorTutoring,
  ErrorTutoringItem,
  PackedQuestion,
} from '../../src/modules/error-tutor/domain/index.ts';

export const TUTOR_IDS = {
  q1: '11111111-1111-4111-8111-111111111111',
  q2: '22222222-2222-4222-8222-222222222222',
  q3: '33333333-3333-4333-8333-333333333333',
  q4: '44444444-4444-4444-8444-444444444444',
  q5: '55555555-5555-4555-8555-555555555555',
  q6: '66666666-6666-4666-8666-666666666666',
} as const;

const DATABASE_TOPIC = {
  topicId: 'banco_dados',
  topicName: 'Banco de dados',
  classifiedSubtopic: 'Normalização',
  subtopics: ['Normalização', 'SQL', 'Transações'],
};

export function packedQ1(overrides: Partial<PackedQuestion> = {}): PackedQuestion {
  return {
    order: 1,
    id: TUTOR_IDS.q1,
    examBoard: 'Banca Fictícia',
    agency: 'Tribunal Fictício',
    year: 2025,
    position: 'Analista de TI',
    format: 'multiple_choice',
    baseText: null,
    statement: 'Qual forma normal elimina dependências parciais da chave?',
    options: [
      { letter: 'A', text: 'Primeira forma normal' },
      { letter: 'B', text: 'Forma normal de Boyce-Codd' },
      { letter: 'C', text: 'Segunda forma normal' },
      { letter: 'D', text: 'Quarta forma normal' },
    ],
    answerKey: 'C',
    outcome: 'wrong',
    answer: 'B',
    sourceKey: 'banca-ficticia-2025-analista',
    number: 12,
    topics: [DATABASE_TOPIC],
    ...overrides,
  };
}

export function packedQ2(overrides: Partial<PackedQuestion> = {}): PackedQuestion {
  return {
    order: 2,
    id: TUTOR_IDS.q2,
    examBoard: 'Banca Fictícia',
    agency: 'Tribunal Fictício',
    year: 2024,
    position: 'Técnico de TI',
    format: 'true_false',
    baseText: 'Uma política de controle de acesso fictícia.',
    statement: 'O acesso deve seguir o princípio do menor privilégio.',
    options: null,
    answerKey: 'C',
    outcome: 'correct_guess',
    answer: 'C',
    sourceKey: null,
    number: null,
    topics: [
      {
        topicId: 'seg_gestao',
        topicName: 'Gestão de segurança',
        classifiedSubtopic: null,
        subtopics: ['Controle de acesso', 'Gestão de riscos'],
      },
    ],
    ...overrides,
  };
}

export function packedQ3(overrides: Partial<PackedQuestion> = {}): PackedQuestion {
  return {
    order: 3,
    id: TUTOR_IDS.q3,
    examBoard: 'Banca Fictícia',
    agency: null,
    year: null,
    position: null,
    format: 'multiple_choice',
    baseText: null,
    statement: 'Segundo a norma fictícia NF 1:2010, qual é o processo de governança?',
    options: [
      { letter: 'A', text: 'Avaliar' },
      { letter: 'B', text: 'Construir' },
      { letter: 'C', text: 'Executar' },
      { letter: 'D', text: 'Monitorar' },
      { letter: 'E', text: 'Entregar' },
    ],
    answerKey: 'A',
    outcome: 'wrong',
    answer: 'D',
    sourceKey: 'banca-ficticia-2015-analista',
    number: 40,
    topics: [
      {
        topicId: 'governanca_ti',
        topicName: 'Governança de TI',
        classifiedSubtopic: 'Frameworks',
        subtopics: ['Frameworks'],
      },
    ],
    ...overrides,
  };
}

export function packedQ6(overrides: Partial<PackedQuestion> = {}): PackedQuestion {
  return {
    ...packedQ1(),
    order: 1,
    id: TUTOR_IDS.q6,
    statement: 'Em Java, qual palavra-chave impede a herança de uma classe?',
    options: [
      { letter: 'A', text: 'static' },
      { letter: 'B', text: 'final' },
      { letter: 'C', text: 'abstract' },
      { letter: 'D', text: 'private' },
    ],
    answerKey: 'B',
    answer: 'A',
    topics: [
      {
        topicId: 'linguagens_poo',
        topicName: 'Linguagens e orientação a objetos',
        classifiedSubtopic: 'Java',
        subtopics: ['Java', 'Python'],
      },
    ],
    ...overrides,
  };
}

export function tutoringPack(): PackedQuestion[] {
  return [packedQ1(), packedQ2(), packedQ3()];
}

export function itemQ1(overrides: Partial<ErrorTutoringItem> = {}): ErrorTutoringItem {
  return {
    question_id: TUTOR_IDS.q1,
    why_correct: 'A segunda forma normal exige que nenhum atributo dependa de parte da chave.',
    options: [
      { letter: 'A', verdict: 'wrong', why: 'A 1FN trata de atributos atômicos.' },
      { letter: 'B', verdict: 'wrong', why: 'A FNBC trata de determinantes que não são chave.' },
      { letter: 'C', verdict: 'correct', why: 'A 2FN elimina dependências parciais.' },
      { letter: 'D', verdict: 'wrong', why: 'A 4FN trata de dependências multivaloradas.' },
    ],
    true_false: null,
    sources: [{ citation: 'Livro Fictício de Bancos, cap. 3', certainty: 'confirmed' }],
    source_unknown: false,
    outdated_suggestion: null,
    cards: [
      {
        topic_id: 'banco_dados',
        subtopic: 'Normalização',
        front: 'Qual forma normal elimina dependências parciais?',
        back: 'A segunda forma normal (2FN).',
        citation: 'Livro Fictício de Bancos, cap. 3',
      },
      {
        topic_id: 'banco_dados',
        subtopic: 'Normalização',
        front: 'O que exige a primeira forma normal?',
        back: 'Atributos atômicos.',
        citation: null,
      },
    ],
    ...overrides,
  };
}

export function itemQ2(overrides: Partial<ErrorTutoringItem> = {}): ErrorTutoringItem {
  return {
    question_id: TUTOR_IDS.q2,
    why_correct: 'O menor privilégio concede só o acesso necessário à função.',
    options: null,
    true_false: { key: 'C', exact_point: 'O item descreve o menor privilégio sem exceção.' },
    sources: [{ citation: 'Norma Fictícia NF 2:2022, 5.15', certainty: 'uncertain' }],
    source_unknown: false,
    outdated_suggestion: null,
    cards: [
      {
        topic_id: 'seg_gestao',
        subtopic: 'Controle de acesso',
        front: 'O que diz o princípio do menor privilégio?',
        back: 'Conceder só o acesso necessário à função.',
        citation: 'Norma Fictícia NF 2:2022, 5.15',
      },
    ],
    ...overrides,
  };
}

export function itemQ3(overrides: Partial<ErrorTutoringItem> = {}): ErrorTutoringItem {
  return {
    question_id: TUTOR_IDS.q3,
    why_correct: 'Na NF 1:2010, avaliar é um dos processos de governança.',
    options: [
      { letter: 'A', verdict: 'correct', why: 'Avaliar é governança.' },
      { letter: 'B', verdict: 'wrong', why: 'Construir é gestão.' },
      { letter: 'C', verdict: 'wrong', why: 'Executar é gestão.' },
      { letter: 'D', verdict: 'wrong', why: 'Monitorar mudou de nome na revisão.' },
      { letter: 'E', verdict: 'wrong', why: 'Entregar é gestão.' },
    ],
    true_false: null,
    sources: [],
    source_unknown: true,
    outdated_suggestion: {
      reason: 'A NF 1:2010 foi revista e mudou os processos.',
      replaced_by: 'NF 1:2019',
    },
    cards: [],
    ...overrides,
  };
}

export function tutoringK1(items?: ErrorTutoringItem[]): ErrorTutoring {
  return { schema_version: 1, items: items ?? [itemQ1(), itemQ2(), itemQ3()] };
}
