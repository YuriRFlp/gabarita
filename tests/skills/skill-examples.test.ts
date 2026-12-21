import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tutoringPack } from '#factories/error-tutoring';
import { parseErrorTutoring } from '@/modules/error-tutor/actions/error-tutoring-schema';
import {
  ERROR_TUTOR_SKILL,
  ERROR_TUTOR_SKILL_VERSION,
  buildErrorTutoringInput,
  validateErrorTutoring,
} from '@/modules/error-tutor/domain';
import { parseFrontmatter } from '../../scripts/pack-skills.ts';

function readSkillFile(path: string): string {
  return readFileSync(new URL(`../../ai/skills/error-tutor/${path}`, import.meta.url), 'utf8');
}

describe('error-tutor skill — CA-6', () => {
  const skill = readSkillFile('SKILL.md');

  it('declares the version the platform records', () => {
    expect(parseFrontmatter(skill)).toMatchObject({
      name: ERROR_TUTOR_SKILL,
      version: ERROR_TUTOR_SKILL_VERSION,
    });
  });

  it.each(['Entradas', 'Explicação', 'Fontes', 'Desatualizada', 'Cartões', 'Saída'])(
    'has the section %s',
    (section) => {
      expect(skill).toMatch(new RegExp(`^## ${section}$`, 'm'));
    },
  );

  it('has as input example the pack the platform generates', () => {
    expect(readSkillFile('examples/input.example.md')).toBe(
      buildErrorTutoringInput(tutoringPack(), ERROR_TUTOR_SKILL_VERSION),
    );
  });

  it('has an output example the importer accepts for that pack', () => {
    const parsed = parseErrorTutoring(readSkillFile('examples/tutoring.example.json'));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));

    const result = validateErrorTutoring(parsed.value, tutoringPack());

    expect(result).toMatchObject({ ok: true });
  });
});
