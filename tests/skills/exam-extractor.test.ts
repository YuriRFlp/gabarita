import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadContext } from '#factories/exam-papers';
import { parseExamPaperFile } from '@/modules/questions/actions/exam-paper-file-schema';
import { examPaperToBatch } from '@/modules/questions/domain/exam-paper-file';
import { parseFrontmatter } from '../../scripts/pack-skills.ts';

function readSkillFile(path: string): string {
  return readFileSync(
    new URL(`../../.claude/skills/exam-extractor/${path}`, import.meta.url),
    'utf8',
  );
}

const skill = readSkillFile('SKILL.md');
const example = readSkillFile('examples/paper.example.json');

describe('exam-extractor skill — CA-7', () => {
  it('has a valid frontmatter', () => {
    expect(parseFrontmatter(skill)).toMatchObject({
      name: 'exam-extractor',
      version: expect.stringMatching(/^\d+\.\d+\.\d+$/),
    });
  });

  it.each(['Entradas', 'Modos', 'Regras', 'Relatório', 'Exemplo'])('has the section %s', (name) => {
    expect(skill).toMatch(new RegExp(`^## ${name}$`, 'm'));
  });
});

describe('exam-extractor example — CA-8', () => {
  const parsed = parseExamPaperFile(example);
  const raw = JSON.parse(example) as {
    court: string;
    notes: string[];
    sources: Array<{ url: string }>;
    questions: Array<{ topics: unknown[] }>;
  };

  it('is accepted by the loader without any issue', () => {
    if (!parsed.ok) throw new Error(parsed.messages.join('\n'));

    expect(examPaperToBatch(parsed.file, loadContext())).toMatchObject({ ok: true });
  });

  it('is fictitious and fully classified', () => {
    expect(raw.court).toBe('TRT-99');
    for (const question of raw.questions) expect(question.topics.length).toBeGreaterThan(0);
    for (const source of raw.sources) {
      expect(new URL(source.url).hostname).toMatch(/(^|\.)trt99\.jus\.br$/);
    }
  });

  it('records the skill version in the last note', () => {
    const { version } = parseFrontmatter(skill);

    expect(raw.notes.at(-1)).toMatch(
      new RegExp(`^exam-extractor ${version} · (conferir|classificar) · \\d{4}-\\d{2}-\\d{2}$`),
    );
  });
});
