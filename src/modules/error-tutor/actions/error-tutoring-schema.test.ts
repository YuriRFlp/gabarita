import { describe, expect, it } from 'vitest';
import { itemQ1, itemQ2, tutoringK1 } from '#factories/error-tutoring';
import { MAX_RAW_RESPONSE_BYTES } from '@/modules/questions';
import { errorTutoringSchema, parseErrorTutoring } from './error-tutoring-schema';

function k1Json(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(tutoringK1())) as Record<string, unknown>;
}

function items(root: Record<string, unknown>): Array<Record<string, unknown>> {
  return root.items as Array<Record<string, unknown>>;
}

function firstItem(root: Record<string, unknown>): Record<string, unknown> {
  return items(root)[0]!;
}

function firstCard(root: Record<string, unknown>): Record<string, unknown> {
  return (firstItem(root).cards as Array<Record<string, unknown>>)[0]!;
}

function rejects(root: unknown): boolean {
  return !errorTutoringSchema.safeParse(root).success;
}

describe('errorTutoringSchema — CA-1', () => {
  it('accepts K1', () => {
    expect(errorTutoringSchema.safeParse(tutoringK1()).success).toBe(true);
  });

  it('rejects an extra key at the root', () => {
    expect(rejects({ ...k1Json(), extra: 1 })).toBe(true);
  });

  it('rejects an extra key in an item', () => {
    const root = k1Json();
    firstItem(root).extra = 1;
    expect(rejects(root)).toBe(true);
  });

  it('rejects an extra key in a card', () => {
    const root = k1Json();
    firstCard(root).extra = 1;
    expect(rejects(root)).toBe(true);
  });

  it('rejects an extra key in a source', () => {
    const root = k1Json();
    (firstItem(root).sources as Array<Record<string, unknown>>)[0]!.extra = 1;
    expect(rejects(root)).toBe(true);
  });

  it('rejects an extra key in an option', () => {
    const root = k1Json();
    (firstItem(root).options as Array<Record<string, unknown>>)[0]!.extra = 1;
    expect(rejects(root)).toBe(true);
  });

  it('rejects an extra key in true_false', () => {
    const root = k1Json();
    (items(root)[1]!.true_false as Record<string, unknown>).extra = 1;
    expect(rejects(root)).toBe(true);
  });

  it('rejects an extra key in the outdated suggestion', () => {
    const root = k1Json();
    (items(root)[2]!.outdated_suggestion as Record<string, unknown>).extra = 1;
    expect(rejects(root)).toBe(true);
  });

  it.each([
    'why_correct',
    'options',
    'true_false',
    'sources',
    'source_unknown',
    'outdated_suggestion',
    'cards',
  ])('rejects an item without %s', (key) => {
    const root = k1Json();
    delete firstItem(root)[key];
    expect(rejects(root)).toBe(true);
  });

  it('rejects a card without citation', () => {
    const root = k1Json();
    delete firstCard(root).citation;
    expect(rejects(root)).toBe(true);
  });

  it.each([0, 2, '1'])('rejects schema_version %s', (version) => {
    expect(rejects({ ...k1Json(), schema_version: version })).toBe(true);
  });

  it('rejects a question_id that is not a uuid', () => {
    const root = k1Json();
    firstItem(root).question_id = 'q1';
    expect(rejects(root)).toBe(true);
  });

  it('rejects a certainty other than confirmed and uncertain', () => {
    const root = k1Json();
    (firstItem(root).sources as Array<Record<string, unknown>>)[0]!.certainty = 'probable';
    expect(rejects(root)).toBe(true);
  });

  it('accepts 5 sources and rejects 6', () => {
    const source = { citation: 'Livro Fictício de Bancos, cap. 3', certainty: 'confirmed' };
    const root = k1Json();
    firstItem(root).sources = Array.from({ length: 5 }, () => source);
    expect(rejects(root)).toBe(false);
    firstItem(root).sources = Array.from({ length: 6 }, () => source);
    expect(rejects(root)).toBe(true);
  });

  it('accepts a front of 200 characters after trim and rejects 201', () => {
    const root = k1Json();
    firstCard(root).front = `  ${'a'.repeat(200)}  `;
    expect(rejects(root)).toBe(false);
    firstCard(root).front = 'a'.repeat(201);
    expect(rejects(root)).toBe(true);
  });

  it('accepts a back of 400 characters after trim and rejects 401', () => {
    const root = k1Json();
    firstCard(root).back = ` ${'a'.repeat(400)} `;
    expect(rejects(root)).toBe(false);
    firstCard(root).back = 'a'.repeat(401);
    expect(rejects(root)).toBe(true);
  });

  it.each(['front', 'back'])('rejects a %s made only of spaces', (key) => {
    const root = k1Json();
    firstCard(root)[key] = '   ';
    expect(rejects(root)).toBe(true);
  });

  it('accepts 3 cards per item and rejects 4', () => {
    const card = itemQ1().cards[0];
    const root = k1Json();
    firstItem(root).cards = [card, card, card];
    expect(rejects(root)).toBe(false);
    firstItem(root).cards = [card, card, card, card];
    expect(rejects(root)).toBe(true);
  });

  it('accepts 10 items and rejects 11', () => {
    expect(rejects(tutoringK1(Array.from({ length: 10 }, () => itemQ2())))).toBe(false);
    expect(rejects(tutoringK1(Array.from({ length: 11 }, () => itemQ2())))).toBe(true);
  });

  it('rejects an empty list of items', () => {
    expect(rejects(tutoringK1([]))).toBe(true);
  });

  it('trims the texts', () => {
    const root = k1Json();
    firstCard(root).front = '  Pergunta?  ';
    const parsed = errorTutoringSchema.parse(root);
    expect(parsed.items[0]?.cards[0]?.front).toBe('Pergunta?');
  });
});

function messages(raw: string): string[] {
  const result = parseErrorTutoring(raw);
  if (result.ok) throw new Error('expected issues');
  return result.issues.map((issue) => issue.message);
}

describe('parseErrorTutoring — CA-5', () => {
  const json = JSON.stringify(tutoringK1(), null, 2);

  it('accepts the JSON of K1', () => {
    expect(parseErrorTutoring(json)).toEqual({ ok: true, value: tutoringK1() });
  });

  it('rejects an empty text', () => {
    expect(messages('  \n ')).toEqual(['Cole a resposta do Claude.']);
  });

  it('rejects invalid JSON with the position of the error', () => {
    expect(messages('{"schema_version": 1,}')).toEqual([
      expect.stringMatching(/^A resposta colada não é um JSON válido/),
    ]);
  });

  it('rejects a response above 1 MB', () => {
    expect(messages(`{${' '.repeat(MAX_RAW_RESPONSE_BYTES)}}`)).toEqual([
      'A resposta colada passa de 1 MB; escolha menos questões e tente de novo.',
    ]);
  });

  it('accepts the JSON inside a single code block tagged json', () => {
    expect(parseErrorTutoring(`\n\`\`\`json\n${json}\n\`\`\`\n`).ok).toBe(true);
  });

  it('accepts the JSON inside a single code block without a tag', () => {
    expect(parseErrorTutoring(`\`\`\`\n${json}\n\`\`\``).ok).toBe(true);
  });

  it('rejects a code block with text outside it', () => {
    expect(messages(`Aqui está:\n\`\`\`json\n${json}\n\`\`\``)).toEqual([
      expect.stringMatching(/^A resposta colada não é um JSON válido/),
    ]);
  });

  it('rejects two code blocks', () => {
    expect(messages(`\`\`\`json\n${json}\n\`\`\`\n\`\`\`json\n${json}\n\`\`\``)).toEqual([
      expect.stringMatching(/^A resposta colada não é um JSON válido/),
    ]);
  });

  it('names the item and the field of a missing key', () => {
    const root = k1Json();
    delete firstCard(root).citation;
    expect(messages(JSON.stringify(root))).toEqual(['Item 1: falta o campo `cards[0].citation`.']);
  });

  it('names the item and the field of an invalid value', () => {
    const root = k1Json();
    firstCard(root).front = '   ';
    expect(messages(JSON.stringify(root))).toEqual(['Item 1: valor inválido em `cards[0].front`.']);
  });

  it('names an unexpected key', () => {
    const root = k1Json();
    firstItem(root).topic_id = 'banco_dados';
    expect(messages(JSON.stringify(root))).toEqual(['Item 1: campo não esperado `topic_id`.']);
  });

  it('names an invalid schema_version at the root', () => {
    expect(messages(JSON.stringify({ ...k1Json(), schema_version: 2 }))).toEqual([
      'Valor inválido em `schema_version`.',
    ]);
  });

  it('explains the limit of items', () => {
    expect(messages(JSON.stringify(tutoringK1([])))).toEqual([
      'O JSON precisa ter de 1 a 10 itens, um por questão do pacote.',
    ]);
  });
});
