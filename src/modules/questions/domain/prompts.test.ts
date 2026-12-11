import { IMPORT_CONTEXT } from '#factories/question-batches';
import { describe, expect, it } from 'vitest';
import { buildPaperExtractionPrompt, type PromptCatalog } from './prompts';

const catalog: PromptCatalog = {
  ...IMPORT_CONTEXT,
  topicNames: new Map([
    ['banco_dados', 'Banco de dados'],
    ['redes', 'Redes'],
    ['portugues', 'Língua Portuguesa'],
  ]),
  knownAgencies: ['TRT-99', 'TRF-98'],
};

function jsonBlock(prompt: string): unknown {
  const match = /```json\n([\s\S]*?)\n```/.exec(prompt);
  return JSON.parse(match![1]!);
}

describe('buildPaperExtractionPrompt — CA-13', () => {
  const prompt = buildPaperExtractionPrompt(catalog);

  it('lists the technical topic ids with their subtopic names and no general topic', () => {
    expect(prompt).toContain('`banco_dados` (Banco de dados): "SQL", "Modelagem"');
    expect(prompt).toContain('`redes` (Redes): "TCP/IP"');
    expect(prompt).not.toContain('portugues');
  });

  it('lists the exam boards, the exams and the agencies already used', () => {
    expect(prompt).toContain('`fcc`');
    expect(prompt).toContain('`cebraspe`');
    expect(prompt).toContain('`trt99`: TRT-99 (XX), 2024, banca `fcc`');
    expect(prompt).toContain('`trf98`: TRF-98, 2023, banca `cebraspe`');
    expect(prompt).toContain('- TRT-99\n- TRF-98');
  });

  it('states the rules: answer key, annulled, figure, general topic, IT positions only', () => {
    expect(prompt).toContain('gabarito **definitivo**');
    expect(prompt).toContain('`answer_key_status: "preliminary"`');
    expect(prompt).toContain('`annulled: true` e `answer_key: null`');
    expect(prompt).toContain('`reason: "figure"`');
    expect(prompt).toContain('`reason: "general_topic"`');
    expect(prompt).toContain('cargo fora de TI');
    expect(prompt).toContain('só o JSON');
  });

  it('carries an example in the extraction schema, with the amendment fields', () => {
    expect(jsonBlock(prompt)).toMatchObject({
      schema_version: 1,
      paper: { agency_kind: 'court', answer_key_status: 'final' },
      questions: [{ number: 41, annulled: false, outdated: null }],
      skipped: [{ reason: 'figure' }],
    });
  });

  it('says so when no agency was imported yet', () => {
    expect(buildPaperExtractionPrompt({ ...catalog, knownAgencies: [] })).toContain(
      '(nenhum órgão importado ainda)',
    );
  });
});
