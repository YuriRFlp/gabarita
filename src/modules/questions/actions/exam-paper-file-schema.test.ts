import { describe, expect, it } from 'vitest';
import { P1_ID, P2_ID, paperJson, rawPaper, type RawPaper } from '#factories/exam-papers';
import { parseExamPaperFile } from './exam-paper-file-schema';

function parseChanged(change: (json: RawPaper) => void) {
  const json = paperJson(P1_ID);
  change(json);
  return parseExamPaperFile(JSON.stringify(json));
}

function messagesOf(result: ReturnType<typeof parseExamPaperFile>): string {
  return result.ok ? '' : result.messages.join('\n');
}

describe('CA-1 — examPaperFileSchema', () => {
  it.each([P1_ID, P2_ID])('aceita a fixture %s', (id) => {
    expect(parseExamPaperFile(rawPaper(id)).ok).toBe(true);
  });

  it.each([
    [
      'chave desconhecida',
      (json: RawPaper) => (json.questions[0]!.extra = 1),
      'questions[0]: campo não esperado (extra)',
    ],
    [
      'schema_version diferente de 1.1',
      (json: RawPaper) => (json.schema_version = '1.0'),
      'schema_version',
    ],
    [
      'gabarito fora de A–E',
      (json: RawPaper) => (json.questions[0]!.answer = 'F'),
      'questions[0].answer',
    ],
    [
      'confiança desconhecida',
      (json: RawPaper) => (json.questions[2]!.topics[0]!.confidence = 'medium-high'),
      'questions[2].topics[0].confidence',
    ],
    [
      'quatro assuntos',
      (json: RawPaper) =>
        (json.questions[0]!.topics = Array(4).fill(json.questions[0]!.topics[0]!)),
      'questions[0].topics',
    ],
    [
      'outdated sem reason',
      (json: RawPaper) =>
        (json.questions[0]!.outdated = { replaced_by: 'x', marked_on: '2026-11-30' }),
      'questions[0].outdated.reason',
    ],
  ])('rejeita %s e aponta o caminho', (_case, change, path) => {
    expect(messagesOf(parseChanged(change))).toContain(path);
  });

  it.each([
    ['enunciado', 10_000, (json: RawPaper, text: string) => (json.questions[0]!.statement = text)],
    ['texto-base', 20_000, (json: RawPaper, text: string) => (json.stimuli[0]!.text = text)],
    [
      'alternativa',
      2_000,
      (json: RawPaper, text: string) => (json.questions[0]!.options = [{ key: 'A', text }]),
    ],
  ])('limita o %s a %i caracteres', (_field, max, change) => {
    expect(parseChanged((json) => change(json, 'a'.repeat(max))).ok).toBe(true);
    expect(parseChanged((json) => change(json, 'a'.repeat(max + 1))).ok).toBe(false);
  });

  it('rejeita questão que aponta para texto-base inexistente', () => {
    const result = parseChanged((json) => (json.questions[4]!.stimulus_id = 's9'));

    expect(messagesOf(result)).toContain('questions[4].stimulus_id');
  });

  it('não repete o valor recusado na mensagem', () => {
    const result = parseChanged((json) => (json.questions[0]!.answer = 'texto sigiloso'));

    expect(messagesOf(result)).not.toContain('sigiloso');
  });

  it('informa que o arquivo não é JSON', () => {
    expect(parseExamPaperFile('{ "id": ')).toEqual({
      ok: false,
      messages: ['O arquivo não é um JSON válido.'],
    });
  });

  it('usa "raiz" quando o problema é o documento inteiro', () => {
    expect(messagesOf(parseExamPaperFile('[]'))).toContain('raiz');
    expect(messagesOf(parseChanged((json) => (json.surprise = 1)))).toContain(
      'raiz: campo não esperado (surprise)',
    );
  });
});
