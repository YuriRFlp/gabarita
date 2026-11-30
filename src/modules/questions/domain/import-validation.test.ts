import {
  IMPORT_CONTEXT,
  L1_EXPECTED_COUNT,
  fictitiousOptions,
  generatedQuestion,
  l1Batch,
  l1Question,
} from '#factories/question-batches';
import { describe, expect, it } from 'vitest';
import { validateGeneratedBatch, validatePaperBatch } from './import-validation';
import type { BatchQuestion, GeneratedRequest, ImportIssue, PaperBatch } from './question-types';

const NOW = new Date('2026-11-30T15:00:00Z');

function withQuestion(question: BatchQuestion, batch: PaperBatch = l1Batch()): PaperBatch {
  return {
    ...batch,
    questions: batch.questions.map((current) =>
      current.number === question.number ? question : current,
    ),
  };
}

function issuesOf(batch: PaperBatch, expected = L1_EXPECTED_COUNT): ReadonlyArray<ImportIssue> {
  const result = validatePaperBatch(batch, expected, IMPORT_CONTEXT, NOW);
  return result.ok ? [] : result.issues;
}

function kinds(batch: PaperBatch, expected = L1_EXPECTED_COUNT): string[] {
  return issuesOf(batch, expected).map((issue) => issue.kind);
}

describe('validatePaperBatch — L1', () => {
  it('accepts L1 with the subtopic names resolved and the annulled question kept', () => {
    const batch = l1Batch();
    const question = l1Question(41, {
      topics: [
        { topicId: 'banco_dados', subtopicName: 'SQL' },
        { topicId: 'redes', subtopicName: null },
      ],
    });

    const result = validatePaperBatch(withQuestion(question, batch), 10, IMPORT_CONTEXT, NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.questions).toHaveLength(9);
    expect(result.questions[0]!.topics).toEqual([
      { topicId: 'banco_dados', subtopicId: 'sub-sql' },
      { topicId: 'redes', subtopicId: null },
    ]);
    expect(result.questions.find((q) => q.number === 47)).toMatchObject({
      annulled: true,
      answerKey: null,
    });
    expect(result.questions[0]!.canonicalContent).toContain('fcc');
  });
});

describe('validatePaperBatch — CA-4: format × answer key × options', () => {
  it('rejects true_false with a key outside C/E', () => {
    const question = l1Question(41, { format: 'true_false', options: null, answerKey: 'A' });
    expect(kinds(withQuestion(question))).toContain('answer_key_format');
  });

  it('rejects true_false with options', () => {
    const question = l1Question(41, { format: 'true_false', answerKey: 'C' });
    expect(issuesOf(withQuestion(question))).toContainEqual({
      kind: 'options_shape',
      format: 'true_false',
      index: 0,
      questionNumber: 41,
    });
  });

  it('rejects multiple_choice without options', () => {
    expect(kinds(withQuestion(l1Question(41, { options: null })))).toContain('options_shape');
  });

  it('rejects multiple_choice with 3 or 6 options', () => {
    const three = l1Question(41, { options: fictitiousOptions(3), answerKey: 'A' });
    const six = l1Question(41, {
      options: [...fictitiousOptions(5), { letter: 'A', text: 'Sexta fictícia' }],
    });
    expect(kinds(withQuestion(three))).toContain('options_shape');
    expect(kinds(withQuestion(six))).toContain('options_shape');
  });

  it('rejects letters out of sequence from A or repeated', () => {
    const skipping = l1Question(41, {
      options: [
        { letter: 'A', text: 'a' },
        { letter: 'B', text: 'b' },
        { letter: 'D', text: 'd' },
        { letter: 'E', text: 'e' },
      ],
    });
    const repeated = l1Question(41, {
      options: [
        { letter: 'A', text: 'a' },
        { letter: 'A', text: 'b' },
        { letter: 'C', text: 'c' },
        { letter: 'D', text: 'd' },
      ],
    });
    expect(kinds(withQuestion(skipping))).toContain('options_shape');
    expect(kinds(withQuestion(repeated))).toContain('options_shape');
  });

  it('rejects key E with 4 options', () => {
    const question = l1Question(41, { options: fictitiousOptions(4), answerKey: 'E' });
    expect(issuesOf(withQuestion(question))).toContainEqual({
      kind: 'answer_key_format',
      format: 'multiple_choice',
      index: 0,
      questionNumber: 41,
    });
  });

  it('accepts true_false with C or E and multiple_choice A–D or A–E', () => {
    const trueFalse = l1Question(41, { format: 'true_false', options: null, answerKey: 'C' });
    const fourOptions = l1Question(42, { options: fictitiousOptions(4), answerKey: 'D' });
    const batch = withQuestion(fourOptions, withQuestion(trueFalse));
    expect(validatePaperBatch(batch, 10, IMPORT_CONTEXT, NOW).ok).toBe(true);
  });
});

describe('validatePaperBatch — CA-5: annulled', () => {
  it('accepts annulled with a null key', () => {
    expect(issuesOf(l1Batch())).toEqual([]);
  });

  it('rejects annulled with a key', () => {
    const question = l1Question(47, { answerKey: 'B' });
    expect(kinds(withQuestion(question))).toEqual(['annulled_with_key']);
  });

  it('rejects a key missing on a question that is not annulled', () => {
    const question = l1Question(43, { answerKey: null });
    expect(issuesOf(withQuestion(question))).toEqual([
      { kind: 'missing_key', index: 2, questionNumber: 43 },
    ]);
  });
});

describe('validatePaperBatch — CA-6: numbering and count', () => {
  it('accepts numbering that does not start at 1', () => {
    expect(validatePaperBatch(l1Batch(), 10, IMPORT_CONTEXT, NOW).ok).toBe(true);
  });

  it('rejects a number repeated between a question and a skipped one', () => {
    const batch = l1Batch({ skipped: [{ number: 48, reason: 'figure', note: null }] });
    expect(issuesOf(batch)).toContainEqual({ kind: 'numbering_repeated', repeated: [48] });
  });

  it('rejects a number repeated between two questions', () => {
    const batch = l1Batch();
    const repeated = {
      ...batch,
      questions: [...batch.questions, l1Question(50, { statement: 'Outra fictícia' })],
    };
    expect(issuesOf(repeated, 11)).toContainEqual({ kind: 'numbering_repeated', repeated: [50] });
  });

  it('rejects a gap (41 to 50 without 45)', () => {
    const batch = l1Batch();
    const gap = {
      ...batch,
      questions: batch.questions.filter((question) => question.number !== 45),
    };
    expect(issuesOf(gap)).toContainEqual({ kind: 'numbering_gap', missing: [45] });
  });

  it('rejects a count different from the expected one', () => {
    expect(issuesOf(l1Batch(), 11)).toEqual([{ kind: 'count_mismatch', expected: 11, found: 10 }]);
  });
});

describe('validatePaperBatch — CA-7: topics', () => {
  function withTopics(topics: BatchQuestion['topics']): PaperBatch {
    return withQuestion(l1Question(44, { topics }));
  }

  it('rejects a general topic', () => {
    expect(issuesOf(withTopics([{ topicId: 'portugues', subtopicName: null }]))).toEqual([
      { kind: 'general_topic', topicId: 'portugues', index: 3, questionNumber: 44 },
    ]);
  });

  it('rejects a topic missing from the taxonomy', () => {
    expect(kinds(withTopics([{ topicId: 'inexistente', subtopicName: null }]))).toEqual([
      'unknown_topic',
    ]);
  });

  it('rejects an unknown subtopic name and lists the valid ones', () => {
    expect(issuesOf(withTopics([{ topicId: 'banco_dados', subtopicName: 'sql' }]))).toEqual([
      {
        kind: 'unknown_subtopic',
        topicId: 'banco_dados',
        name: 'sql',
        valid: ['SQL', 'Modelagem'],
        index: 3,
        questionNumber: 44,
      },
    ]);
  });

  it('rejects a repeated topic', () => {
    const topics = [
      { topicId: 'redes', subtopicName: null },
      { topicId: 'redes', subtopicName: 'TCP/IP' },
    ];
    expect(kinds(withTopics(topics))).toContain('repeated_topic');
  });

  it('rejects zero or more than 3 topics', () => {
    const four = ['banco_dados', 'redes', 'x', 'y'].map((topicId) => ({
      topicId,
      subtopicName: null,
    }));
    expect(kinds(withTopics([]))).toEqual(['topic_count']);
    expect(kinds(withTopics(four))).toContain('topic_count');
  });
});

describe('validatePaperBatch — CA-8: paper', () => {
  function paperKinds(paper: Partial<PaperBatch['paper']>): string[] {
    const batch = l1Batch();
    return kinds({ ...batch, paper: { ...batch.paper, ...paper } });
  }

  it('rejects an unknown exam board', () => {
    expect(paperKinds({ examBoardId: 'banca_x' })).toContain('unknown_exam_board');
  });

  it('rejects an unknown exam', () => {
    expect(paperKinds({ examId: 'inexistente' })).toEqual(['unknown_exam']);
  });

  it('rejects an exam whose board or year differ', () => {
    expect(paperKinds({ examId: 'trt99', year: 2023 })).toEqual(['exam_mismatch']);
    expect(paperKinds({ examId: 'trf98', year: 2023 })).toContain('exam_mismatch');
  });

  it('rejects an exam linked to a paper of another agency kind', () => {
    expect(paperKinds({ examId: 'trt99', agencyKind: 'other' })).toEqual(['exam_requires_court']);
  });

  it('accepts a matching exam', () => {
    expect(paperKinds({ examId: 'trt99' })).toEqual([]);
  });
});

describe('validatePaperBatch — CA-9: duplicate in the batch', () => {
  it('rejects two questions with the same normalized content, citing both numbers', () => {
    const copy = l1Question(48, {
      statement: `  ${l1Question(41).statement.replace(' ', '  ')}\r\n`,
      answerKey: 'C',
    });
    expect(issuesOf(withQuestion(copy))).toEqual([
      { kind: 'duplicate_in_batch', numbers: [41, 48] },
    ]);
  });
});

describe('validatePaperBatch — CA-11: warnings that do not block', () => {
  it('warns when the format differs from the board default and when there is no subtopic', () => {
    const trueFalse = l1Question(41, { format: 'true_false', options: null, answerKey: 'C' });
    const result = validatePaperBatch(withQuestion(trueFalse), 10, IMPORT_CONTEXT, NOW);
    expect(result.ok && result.warnings).toContainEqual({
      kind: 'format_differs_from_board',
      index: 0,
      questionNumber: 41,
    });
    expect(result.ok && result.warnings).toContainEqual({
      kind: 'no_subtopic',
      index: 0,
      questionNumber: 41,
    });
  });

  it('suggests the exam whose court and year match a paper without exam_id', () => {
    const result = validatePaperBatch(l1Batch(), 10, IMPORT_CONTEXT, NOW);
    expect(result.ok && result.warnings).toContainEqual({
      kind: 'possible_exam',
      examId: 'trt99',
      court: 'TRT-99 (XX)',
      year: 2024,
    });
  });

  it('does not suggest an exam of another year', () => {
    const batch = l1Batch();
    const result = validatePaperBatch(
      { ...batch, paper: { ...batch.paper, year: 2022 } },
      10,
      IMPORT_CONTEXT,
      NOW,
    );
    expect(result.ok && result.warnings.some((warning) => warning.kind === 'possible_exam')).toBe(
      false,
    );
  });
});

describe('validatePaperBatch — CA-61: outdated mark', () => {
  const mark = { reason: 'Cobra a norma fictícia NF-1:2013', replacedBy: 'NF-1:2022' };

  it('accepts a question that is annulled and outdated at the same time', () => {
    const question = l1Question(47, { outdated: { ...mark, markedOn: '2026-11-30' } });
    expect(validatePaperBatch(withQuestion(question), 10, IMPORT_CONTEXT, NOW).ok).toBe(true);
  });

  it('rejects a future marked_on in America/Sao_Paulo', () => {
    const lateEvening = new Date('2026-12-01T02:30:00Z');
    const question = l1Question(42, { outdated: { ...mark, markedOn: '2026-12-01' } });
    const result = validatePaperBatch(withQuestion(question), 10, IMPORT_CONTEXT, lateEvening);
    expect(result.ok ? [] : result.issues).toEqual([
      { kind: 'outdated_mark', problem: 'future_date', index: 1, questionNumber: 42 },
    ]);
  });

  it('rejects a marked_on before 2000-01-01', () => {
    const question = l1Question(42, { outdated: { ...mark, markedOn: '1999-12-31' } });
    expect(kinds(withQuestion(question))).toEqual(['outdated_mark']);
  });
});

describe('validateGeneratedBatch — CA-24', () => {
  const request: GeneratedRequest = {
    topicId: 'banco_dados',
    subtopicId: null,
    examBoardId: 'cebraspe',
    format: 'true_false',
    quantity: 2,
  };
  const second = generatedQuestion({
    statement: 'Item fictício: uma visão imaginária guarda dados.',
  });

  it('accepts the requested count, format and topic', () => {
    const result = validateGeneratedBatch(
      { questions: [generatedQuestion(), second] },
      request,
      IMPORT_CONTEXT,
    );
    expect(result.ok).toBe(true);
    expect(result.ok && result.questions[0]!.canonicalContent).toContain('cebraspe');
  });

  it('rejects a count different from the requested one', () => {
    const result = validateGeneratedBatch(
      { questions: [generatedQuestion()] },
      request,
      IMPORT_CONTEXT,
    );
    expect(result.ok ? [] : result.issues).toEqual([
      { kind: 'generated_count', expected: 2, found: 1 },
    ]);
  });

  it('rejects a format different from the requested one', () => {
    const multiple = generatedQuestion({
      format: 'multiple_choice',
      options: fictitiousOptions(),
      answerKey: 'A',
    });
    const result = validateGeneratedBatch(
      { questions: [multiple, second] },
      request,
      IMPORT_CONTEXT,
    );
    expect(result.ok ? [] : result.issues).toContainEqual({
      kind: 'generated_mismatch',
      field: 'format',
      index: 0,
      questionNumber: null,
    });
  });

  it('rejects a question without the requested topic', () => {
    const other = generatedQuestion({ topics: [{ topicId: 'redes', subtopicName: null }] });
    const result = validateGeneratedBatch({ questions: [other, second] }, request, IMPORT_CONTEXT);
    expect(result.ok ? [] : result.issues).toContainEqual({
      kind: 'generated_mismatch',
      field: 'topic',
      index: 0,
      questionNumber: null,
    });
  });

  it('applies the per-question rules (CA-4, CA-7, CA-9) to generated questions', () => {
    const badKey = generatedQuestion({ answerKey: 'B' });
    const general = generatedQuestion({
      statement: 'Outro item fictício.',
      topics: [
        { topicId: 'banco_dados', subtopicName: null },
        { topicId: 'portugues', subtopicName: null },
      ],
    });
    const result = validateGeneratedBatch(
      { questions: [badKey, general] },
      request,
      IMPORT_CONTEXT,
    );
    expect(result.ok ? [] : result.issues.map((issue) => issue.kind)).toEqual([
      'answer_key_format',
      'general_topic',
    ]);
    const duplicate = validateGeneratedBatch(
      { questions: [generatedQuestion(), generatedQuestion()] },
      request,
      IMPORT_CONTEXT,
    );
    expect(duplicate.ok ? [] : duplicate.issues).toEqual([
      { kind: 'duplicate_in_batch', numbers: [1, 2] },
    ]);
  });

  it('rejects an outdated mark in a generated question', () => {
    const marked = generatedQuestion({
      outdated: { reason: 'x', replacedBy: 'y', markedOn: '2026-01-01' },
    });
    const result = validateGeneratedBatch({ questions: [marked, second] }, request, IMPORT_CONTEXT);
    expect(result.ok ? [] : result.issues.map((issue) => issue.kind)).toEqual(['unexpected_field']);
  });
});
