import { describe, expect, it } from 'vitest';
import {
  LOAD_NOW,
  P1_ID,
  P2_ID,
  loadContext,
  paperFile,
  type RawPaper,
} from '#factories/exam-papers';
import { canonicalQuestionContent } from './content-hash';
import { examPaperToBatch } from './exam-paper-file';
import { validatePaperBatch } from './import-validation';
import { describeLoadIssue } from './load-plan';

function convert(change?: (json: RawPaper) => void, id = P1_ID) {
  return examPaperToBatch(paperFile(id, change), loadContext());
}

function converted(change?: (json: RawPaper) => void, id = P1_ID) {
  const result = convert(change, id);
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result;
}

function issuesOf(change: (json: RawPaper) => void) {
  const result = convert(change);
  return result.ok ? [] : result.issues;
}

const questionOf = (result: ReturnType<typeof converted>, number: number) =>
  result.batch.questions.find((question) => question.number === number)!;

const sources = (...list: Array<{ kind?: string; url: string | null }>) => {
  return (json: RawPaper) => {
    json.sources = list.map((source) => ({ file: 'f.pdf', kind: 'caderno', ...source }));
  };
};

describe('CA-3 — conversão da prova', () => {
  it('mapeia banca, órgão, cargo, gabarito e identificador de origem', () => {
    const result = converted();

    expect(result.sourceKey).toBe(P1_ID);
    expect(result.batch.paper).toEqual({
      examBoardId: 'fcc',
      agency: 'TRT-99',
      agencyKind: 'court',
      year: 2024,
      position: 'Analista Judiciário – Tecnologia da Informação',
      examId: null,
      sourceUrl: 'https://www.trt99.jus.br/concurso/caderno.pdf',
      answerKeyStatus: 'final',
    });
  });

  it('mapeia o gabarito preliminar', () => {
    expect(converted(undefined, P2_ID).batch.paper.answerKeyStatus).toBe('preliminary');
  });

  it('mantém só o cargo quando não há especialidade', () => {
    const result = converted((json) => (json.specialty = null));

    expect(result.batch.paper.position).toBe('Analista Judiciário');
  });

  it('bloqueia banca desconhecida', () => {
    const issues = issuesOf((json) => (json.exam_board = 'Banca Inventada'));

    expect(issues).toEqual([{ kind: 'unknown_exam_board', name: 'Banca Inventada' }]);
  });

  it.each([
    ['vincula quando a edição está na taxonomia', {}, 'trt99'],
    ['não vincula sem taxonomy_edition', { taxonomy_edition: false }, null],
    ['não vincula quando o ano difere', { year: 2023 }, null],
    ['não vincula quando a banca difere', { exam_board: 'IBFC' }, null],
    ['não vincula quando o concurso não existe', { court_id: 'trt98' }, null],
  ])('%s', (_case, override, examId) => {
    const result = converted((json) => Object.assign(json, { taxonomy_edition: true }, override));

    expect(result.batch.paper.examId).toBe(examId);
  });

  it('pula assuntos gerais e figura e mantém a anulada sem gabarito', () => {
    const { batch } = converted();

    expect(batch.skipped).toEqual([
      { number: 1, reason: 'general_topic', note: null },
      { number: 2, reason: 'general_topic', note: null },
      { number: 4, reason: 'figure', note: null },
    ]);
    expect(batch.questions.map((question) => question.number)).toEqual([3, 5, 6, 7, 8]);
    expect(questionOf(converted(), 3)).toMatchObject({ annulled: true, answerKey: null });
  });
});

describe('CA-4 — texto-base, alternativas e hash', () => {
  it('junta título, texto do estímulo e comando', () => {
    expect(questionOf(converted(), 5).baseText).toBe(
      'Texto fictício sobre um sistema inventado\nUm tribunal imaginário mantém um sistema que nunca existiu.\n\nCom base no texto fictício, julgue a alternativa.',
    );
  });

  it('usa só o comando quando não há estímulo', () => {
    const result = converted((json) => (json.questions[5]!.command = 'Comando fictício.'));

    expect(questionOf(result, 6).baseText).toBe('Comando fictício.');
  });

  it('deixa o texto-base nulo sem estímulo e sem comando', () => {
    expect(questionOf(converted(), 6).baseText).toBeNull();
  });

  it('converte key em letter e leva o subtópico pelo nome', () => {
    const question = questionOf(converted(), 5);

    expect(question.options?.[0]).toEqual({
      letter: 'A',
      text: 'Alternativa fictícia A da questão 5.',
    });
    expect(question.topics).toEqual([{ topicId: 'banco_dados', subtopicName: 'SQL DDL/DML/DCL' }]);
  });

  it('resolve o subtópico na validação do lote', () => {
    const { batch } = converted();

    const validation = validatePaperBatch(batch, 8, loadContext(), LOAD_NOW);

    if (!validation.ok) throw new Error(JSON.stringify(validation.issues));
    expect(validation.questions.find((question) => question.number === 5)!.topics).toEqual([
      { topicId: 'banco_dados', subtopicId: 'banco_dados-2' },
    ]);
  });

  it.each([
    ['\\r\\n e \\n', 'Ação fictícia\r\nem duas linhas', 'Ação fictícia\nem duas linhas'],
    ['NFC e NFD', 'Ação fictícia'.normalize('NFC'), 'Ação fictícia'.normalize('NFD')],
  ])('não muda o conteúdo do hash entre %s', (_case, first, second) => {
    const content = (text: string) =>
      canonicalQuestionContent({
        examBoardId: 'fcc',
        ...questionOf(
          converted((json) => (json.questions[5]!.statement = text)),
          6,
        ),
      });

    expect(content(first)).toBe(content(second));
  });
});

describe('CA-5 — fonte oficial', () => {
  it.each([
    'https://www.trt99.jus.br/a.pdf',
    'https://concurso.exemplo.gov.br/a.pdf',
    'https://cebraspe.org.br/a.pdf',
    'https://www.concursosfcc.com.br/a.pdf',
  ])('aceita %s', (url) => {
    expect(converted(sources({ url })).batch.paper.sourceUrl).toBe(url);
  });

  it('usa o primeiro caderno oficial, ignorando o de agregador e os outros tipos', () => {
    const result = converted(
      sources(
        { kind: 'gabarito', url: 'https://www.trt99.jus.br/gabarito.pdf' },
        { url: 'https://agregador.example.com/a.pdf' },
        { url: 'https://www.trt99.jus.br/a.pdf' },
        { url: 'https://www.trt99.jus.br/b.pdf' },
      ),
    );

    expect(result.batch.paper.sourceUrl).toBe('https://www.trt99.jus.br/a.pdf');
  });

  it.each([
    ['sem fontes', []],
    ['URL nula', [{ url: null }]],
    ['só http', [{ url: 'http://www.trt99.jus.br/a.pdf' }]],
    ['URL inválida', [{ url: 'caderno.pdf' }]],
    ['só o gabarito tem URL', [{ kind: 'gabarito', url: 'https://www.trt99.jus.br/g.pdf' }]],
  ])('bloqueia com missing_official_source: %s', (_case, list) => {
    const issues = issuesOf(sources(...list));

    expect(issues).toEqual([{ kind: 'missing_official_source', sourceKey: P1_ID }]);
    expect(describeLoadIssue(issues[0]!)).toBe(`Prova ${P1_ID}: falta o link oficial do caderno.`);
  });

  it.each(['agregador.example.com', 'falso-jus.br', 'trt99.jus.br.example.com'])(
    'bloqueia o domínio %s e o cita na mensagem',
    (host) => {
      const issues = issuesOf(sources({ url: `https://${host}/a.pdf` }));

      expect(issues).toEqual([{ kind: 'unofficial_source', host }]);
      expect(describeLoadIssue(issues[0]!)).toContain(host);
    },
  );

  it('não leva comentário e a outras marcas de terceiro', () => {
    const { batch } = converted();

    expect(batch.questions.map((question) => question.commentaryMd)).toEqual(Array(5).fill(null));
  });
});

describe('CA-6 — marca de desatualizada', () => {
  const validateMarkedOn = (markedOn: string) => {
    const { batch } = converted((json) => {
      (json.questions[7]!.outdated as { marked_on: string }).marked_on = markedOn;
    });
    return validatePaperBatch(batch, 8, loadContext(), new Date('2026-12-11T23:30:00-03:00'));
  };

  it('rejeita data futura em Brasília, mesmo já sendo esse dia em UTC', () => {
    expect(validateMarkedOn('2026-12-12')).toEqual({
      ok: false,
      issues: [expect.objectContaining({ kind: 'outdated_mark', problem: 'future_date' })],
    });
  });

  it('aceita a data de hoje em Brasília', () => {
    expect(validateMarkedOn('2026-12-11').ok).toBe(true);
  });
});

describe('CA-7 — classificação', () => {
  it('bloqueia questão sem assunto, com o número na mensagem', () => {
    const issues = issuesOf((json) => (json.questions[4]!.topics = []));

    expect(issues).toEqual([{ kind: 'unclassified', number: 5 }]);
    expect(describeLoadIssue(issues[0]!)).toBe(
      'Questão 5: sem assunto; classifique antes de carregar.',
    );
  });

  it('bloqueia questão de conhecimentos gerais ainda sem assunto', () => {
    expect(issuesOf((json) => (json.questions[0]!.topics = []))).toEqual([
      { kind: 'unclassified', number: 1 },
    ]);
  });

  it.each([5, 1, 4])('bloqueia needs_manual_check preenchido na questão %i', (number) => {
    const issues = issuesOf((json) => {
      json.questions[number - 1]!.needs_manual_check = 'conferir a transcrição';
    });

    expect(issues).toEqual([{ kind: 'needs_manual_check', number }]);
  });

  it('relata a confiança baixa sem bloquear', () => {
    expect(converted().lowConfidence).toEqual([{ number: 7, topicId: 'seg_infra' }]);
  });

  it('não pula a questão que mistura assunto geral e técnico: a validação recusa', () => {
    const { batch } = converted((json) => {
      json.questions[5]!.topics.push({
        topic_id: 'portugues',
        subtopic: null,
        confidence: 'high',
      });
    });

    const validation = validatePaperBatch(batch, 8, loadContext(), LOAD_NOW);

    expect(validation).toEqual({
      ok: false,
      issues: [expect.objectContaining({ kind: 'general_topic', questionNumber: 6 })],
    });
  });
});
