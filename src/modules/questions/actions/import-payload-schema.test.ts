import { l1Json, l2Json } from '#factories/question-batches';
import { describe, expect, it } from 'vitest';
import { MAX_RAW_RESPONSE_BYTES, parsePaperExtraction } from './import-payload-schema';

function paperIssues(json: unknown) {
  const result = parsePaperExtraction(JSON.stringify(json));
  return result.ok ? [] : result.issues;
}

describe('parsePaperExtraction — L1 and L2', () => {
  it('maps L1 to the domain batch', () => {
    const result = parsePaperExtraction(JSON.stringify(l1Json()));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.paper).toMatchObject({
      examBoardId: 'fcc',
      agencyKind: 'court',
      answerKeyStatus: 'final',
    });
    expect(result.value.questions).toHaveLength(9);
    expect(result.value.questions.find((q) => q.number === 47)).toMatchObject({
      annulled: true,
      answerKey: null,
    });
    expect(result.value.skipped).toEqual([
      { number: 49, reason: 'figure', note: 'diagrama fictício' },
    ]);
  });

  it('CA-61: maps L2 with a preliminary key and question 42 outdated', () => {
    const result = parsePaperExtraction(JSON.stringify(l2Json()));
    expect(result.ok && result.value.paper.answerKeyStatus).toBe('preliminary');
    expect(result.ok && result.value.questions.find((q) => q.number === 42)?.outdated).toEqual({
      reason: 'Cobra a versão 2013 da norma fictícia NF-1',
      replacedBy: 'NF-1:2022',
      markedOn: '2026-11-30',
    });
  });

  it('reads an empty answer key as null', () => {
    const json = l1Json();
    json.questions[6]!.answer_key = '';
    const result = parsePaperExtraction(JSON.stringify(json));
    expect(result.ok && result.value.questions[6]!.answerKey).toBeNull();
  });
});

describe('parsePaperExtraction — CA-1: not JSON', () => {
  it('reports invalid JSON with the position from JSON.parse', () => {
    const raw = JSON.stringify(l1Json()).slice(0, -1);
    const result = parsePaperExtraction(raw);
    expect(result).toEqual({
      ok: false,
      issues: [{ kind: 'invalid_json', position: expect.any(Number) }],
    });
  });
});

describe('parsePaperExtraction — CA-2: missing fields', () => {
  it('reports a missing answer_key with the question number', () => {
    const json = l1Json();
    delete json.questions[2]!.answer_key;
    expect(paperIssues(json)).toEqual([
      {
        kind: 'missing_field',
        location: { scope: 'question', index: 2, questionNumber: 43 },
        field: 'answer_key',
      },
    ]);
  });

  it('reports a missing paper year', () => {
    const json = l1Json();
    delete json.paper.year;
    expect(paperIssues(json)).toEqual([
      { kind: 'missing_field', location: { scope: 'paper' }, field: 'year' },
    ]);
  });

  it('rejects an empty questions list', () => {
    expect(paperIssues({ ...l1Json(), questions: [] })).toEqual([
      { kind: 'question_count_limit', min: 1, max: 200 },
    ]);
  });

  it('requires a nullable field to be present with null', () => {
    const json = l1Json();
    delete json.questions[0]!.base_text;
    expect(paperIssues(json)).toEqual([
      {
        kind: 'missing_field',
        location: { scope: 'question', index: 0, questionNumber: 41 },
        field: 'base_text',
      },
    ]);
  });

  it('reports a field with the wrong type as invalid, not missing', () => {
    const json = l1Json();
    json.paper.year = '2024';
    expect(paperIssues(json)).toEqual([
      { kind: 'invalid_field', location: { scope: 'paper' }, field: 'year' },
    ]);
  });

  it('reports a missing root field and a question without a readable number', () => {
    const json = l1Json();
    Reflect.deleteProperty(json, 'skipped');
    delete json.questions[1]!.number;
    expect(paperIssues(json)).toEqual([
      { kind: 'missing_field', location: { scope: 'root' }, field: 'skipped' },
      {
        kind: 'missing_field',
        location: { scope: 'question', index: 1, questionNumber: null },
        field: 'number',
      },
    ]);
  });

  it('rejects a JSON that is not an object', () => {
    expect(paperIssues([1, 2])).toEqual([
      { kind: 'invalid_field', location: { scope: 'root' }, field: '' },
    ]);
  });
});

describe('parsePaperExtraction — CA-3: unexpected keys', () => {
  it('rejects unknown keys at every level, citing them', () => {
    const json = { ...l1Json(), extra: true };
    json.questions[0]!.difficulty = 'alta';
    json.paper.booklet = 'tipo 1';
    json.skipped[0]!.page = 3;
    expect(paperIssues(json)).toEqual([
      { kind: 'unexpected_field', location: { scope: 'root' }, key: 'extra' },
      { kind: 'unexpected_field', location: { scope: 'paper' }, key: 'booklet' },
      {
        kind: 'unexpected_field',
        location: { scope: 'question', index: 0, questionNumber: 41 },
        key: 'difficulty',
      },
      {
        kind: 'unexpected_field',
        location: { scope: 'skipped', index: 0, questionNumber: 49 },
        key: 'page',
      },
    ]);
  });
});

describe('parsePaperExtraction — CA-8 (shape): source_url', () => {
  it('rejects a URL that is not https', () => {
    const json = l1Json();
    json.paper.source_url = 'http://exemplo.gov.br/prova.pdf';
    expect(paperIssues(json)).toEqual([
      { kind: 'invalid_field', location: { scope: 'paper' }, field: 'source_url' },
    ]);
  });
});

describe('parsePaperExtraction — CA-12: limits', () => {
  it('rejects a response above 1 MB before JSON.parse', () => {
    const raw = `{${' '.repeat(MAX_RAW_RESPONSE_BYTES)}}`;
    expect(parsePaperExtraction(raw)).toEqual({
      ok: false,
      issues: [{ kind: 'response_too_large', maxBytes: MAX_RAW_RESPONSE_BYTES }],
    });
  });

  it('rejects more than 200 questions', () => {
    const json = l1Json();
    const many = Array.from({ length: 201 }, (_, index) => ({
      ...json.questions[0]!,
      number: index + 1,
    }));
    expect(paperIssues({ ...json, questions: many })).toContainEqual({
      kind: 'question_count_limit',
      min: 1,
      max: 200,
    });
  });

  it('keeps the JSON order: root, paper, questions by index, skipped', () => {
    const json = l1Json();
    delete json.skipped[0]!.note;
    delete json.questions[5]!.statement;
    delete json.questions[1]!.statement;
    delete json.paper.agency;
    const locations = paperIssues(json).map((issue) =>
      'location' in issue ? issue.location : null,
    );
    expect(locations).toEqual([
      { scope: 'paper' },
      { scope: 'question', index: 1, questionNumber: 42 },
      { scope: 'question', index: 5, questionNumber: 46 },
      { scope: 'skipped', index: 0, questionNumber: 49 },
    ]);
  });
});

describe('parsePaperExtraction — CA-61: amendment fields', () => {
  it('requires answer_key_status and outdated', () => {
    const json = l1Json();
    delete json.paper.answer_key_status;
    delete json.questions[0]!.outdated;
    expect(paperIssues(json)).toEqual([
      { kind: 'missing_field', location: { scope: 'paper' }, field: 'answer_key_status' },
      {
        kind: 'missing_field',
        location: { scope: 'question', index: 0, questionNumber: 41 },
        field: 'outdated',
      },
    ]);
  });

  it('reports a missing outdated reason and an extra key in the mark', () => {
    const json = l2Json();
    const question42 = json.questions[1]!;
    question42.outdated = { replaced_by: 'NF-1:2022', marked_on: '2026-11-30', author: 'x' };
    expect(paperIssues(json)).toEqual([
      {
        kind: 'missing_field',
        location: { scope: 'question', index: 1, questionNumber: 42 },
        field: 'outdated.reason',
      },
      {
        kind: 'unexpected_field',
        location: { scope: 'question', index: 1, questionNumber: 42 },
        key: 'author',
      },
    ]);
  });

  it('rejects an invalid marked_on date', () => {
    const json = l2Json();
    json.questions[1]!.outdated = { reason: 'r', replaced_by: 'n', marked_on: '30/11/2026' };
    expect(paperIssues(json)).toEqual([
      {
        kind: 'invalid_field',
        location: { scope: 'question', index: 1, questionNumber: 42 },
        field: 'outdated.marked_on',
      },
    ]);
  });
});
