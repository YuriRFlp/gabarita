import { describe, expect, it } from 'vitest';
import { packedQ1, packedQ2, packedQ3, tutoringPack } from '#factories/error-tutoring';
import { ERROR_TUTOR_SKILL_VERSION, buildErrorTutoringInput } from './input-pack';

function sectionOf(pack: string, order: number): string {
  const start = pack.indexOf(`## Questão ${order}\n`);
  const next = pack.indexOf('\n## ', start + 1);
  return pack.slice(start, next);
}

describe('buildErrorTutoringInput — CA-11', () => {
  it('writes the skill and its version', () => {
    const pack = buildErrorTutoringInput(tutoringPack(), ERROR_TUTOR_SKILL_VERSION);
    expect(pack).toContain('- Skill: error-tutor');
    expect(pack).toContain('- Versão da skill: 1.0.0');
  });

  it('writes the questions in the chosen order, numbered in the pack', () => {
    const pack = buildErrorTutoringInput(
      [packedQ2({ order: 1 }), packedQ1({ order: 2 })],
      ERROR_TUTOR_SKILL_VERSION,
    );
    expect(sectionOf(pack, 1)).toContain(packedQ2().id);
    expect(sectionOf(pack, 2)).toContain(packedQ1().id);
    expect(pack.indexOf('## Questão 1')).toBeLessThan(pack.indexOf('## Questão 2'));
  });

  it('writes the facts of a multiple choice question', () => {
    const section = sectionOf(buildErrorTutoringInput([packedQ1()], ERROR_TUTOR_SKILL_VERSION), 1);
    for (const expected of [
      `question_id: \`${packedQ1().id}\``,
      'Banca: Banca Fictícia',
      'Órgão: Tribunal Fictício',
      'Ano: 2025',
      'Cargo: Analista de TI',
      'Formato: Múltipla escolha',
      'Gabarito: C',
      'Resposta do usuário: marcou B',
      'Qual forma normal elimina dependências parciais da chave?',
      'A) Primeira forma normal',
      'D) Quarta forma normal',
    ]) {
      expect(section).toContain(expected);
    }
  });

  it('writes each topic with its name, the classified subtopic and the valid subtopics', () => {
    const section = sectionOf(buildErrorTutoringInput([packedQ1()], ERROR_TUTOR_SKILL_VERSION), 1);
    expect(section).toContain('`banco_dados` — Banco de dados');
    expect(section).toContain('Subtópico já classificado: Normalização');
    expect(section).toContain('    - Normalização\n    - SQL\n    - Transações');
  });

  it('writes the base text and the true or false key of a Certo/Errado question', () => {
    const section = sectionOf(
      buildErrorTutoringInput([packedQ2({ order: 1 })], ERROR_TUTOR_SKILL_VERSION),
      1,
    );
    expect(section).toContain('### Texto-base');
    expect(section).toContain('Uma política de controle de acesso fictícia.');
    expect(section).toContain('Formato: Certo/Errado');
    expect(section).toContain('Gabarito: Certo');
    expect(section).toContain('Subtópico já classificado: nenhum');
    expect(section).not.toContain('### Alternativas');
  });

  it('marks the missing agency, year and position as not informed', () => {
    const section = sectionOf(
      buildErrorTutoringInput([packedQ3({ order: 1 })], ERROR_TUTOR_SKILL_VERSION),
      1,
    );
    expect(section).toContain('Órgão: não informado');
    expect(section).toContain('Ano: não informado');
    expect(section).toContain('Cargo: não informado');
  });

  it.each([
    [packedQ1({ outcome: 'wrong', answer: 'B' }), 'marcou B'],
    [packedQ2({ outcome: 'wrong', answer: 'E' }), 'marcou Errado'],
    [packedQ2({ outcome: 'blank', answer: null }), 'deixou em branco'],
    [packedQ2({ outcome: 'correct_guess' }), 'acertou no chute'],
    [packedQ1({ outcome: 'correct_doubt', answer: 'C' }), 'acertou com dúvida'],
  ])('describes the answer of the user (%#)', (question, expected) => {
    const pack = buildErrorTutoringInput([{ ...question, order: 1 }], ERROR_TUTOR_SKILL_VERSION);
    expect(pack).toContain(`Resposta do usuário: ${expected}`);
  });

  it('writes the output schema', () => {
    const pack = buildErrorTutoringInput(tutoringPack(), ERROR_TUTOR_SKILL_VERSION);
    expect(pack).toContain('## Formato da saída');
    expect(pack).toContain('"schema_version": 1');
    expect(pack).toContain('"outdated_suggestion"');
  });

  it('is deterministic for the same input', () => {
    expect(buildErrorTutoringInput(tutoringPack(), ERROR_TUTOR_SKILL_VERSION)).toBe(
      buildErrorTutoringInput(tutoringPack(), ERROR_TUTOR_SKILL_VERSION),
    );
  });

  it('does not carry the paper file key', () => {
    const pack = buildErrorTutoringInput(tutoringPack(), ERROR_TUTOR_SKILL_VERSION);
    expect(pack).not.toContain('banca-ficticia-2025-analista');
  });

  it('has no field for user data or the answer date', () => {
    const question = packedQ1();
    const withUserData = {
      ...question,
      userId: 'user-1',
      email: 'a@b.c',
      answeredAt: '2027-03-01',
    };
    const pack = buildErrorTutoringInput([withUserData], ERROR_TUTOR_SKILL_VERSION);
    expect(pack).not.toContain('user-1');
    expect(pack).not.toContain('a@b.c');
    expect(pack).not.toContain('2027-03-01');
  });
});
