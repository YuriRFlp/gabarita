import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { packSkills, parseFrontmatter } from './pack-skills.ts';

const VALID =
  '---\nname: demo-skill\ndescription: Skill fictícia.\nversion: 1.2.3\n---\n\n# Demo\n';

let root: string;
let skills: string;
let output: string;

async function addSkill(name: string, files: Record<string, string>): Promise<void> {
  await mkdir(join(skills, name, 'examples'), { recursive: true });
  for (const [file, content] of Object.entries(files)) {
    await writeFile(join(skills, name, file), content);
  }
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'pack-skills-'));
  skills = join(root, 'skills');
  output = join(root, 'dist', 'skills');
  await mkdir(skills);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('packSkills — CA-7', () => {
  it('writes one zip per skill with SKILL.md and examples under the skill folder', async () => {
    await addSkill('demo-skill', { 'SKILL.md': VALID, 'examples/input.example.md': 'entrada' });
    await addSkill('other-skill', { 'SKILL.md': VALID.replace('demo-skill', 'other-skill') });

    const written = await packSkills(skills, output);

    expect(written).toEqual([join(output, 'demo-skill.zip'), join(output, 'other-skill.zip')]);
    const zip = unzipSync(await readFile(join(output, 'demo-skill.zip')));
    expect(Object.keys(zip).sort()).toEqual([
      'demo-skill/SKILL.md',
      'demo-skill/examples/input.example.md',
    ]);
    expect(strFromU8(zip['demo-skill/examples/input.example.md']!)).toBe('entrada');
  });

  it('fails for a folder without SKILL.md and writes nothing', async () => {
    await addSkill('demo-skill', { 'SKILL.md': VALID });
    await addSkill('no-manifest', { 'examples/a.md': 'a' });

    await expect(packSkills(skills, output)).rejects.toThrow(
      'Skill "no-manifest": falta o arquivo SKILL.md.',
    );
    await expect(readdir(output)).rejects.toThrow();
  });

  it.each([
    ['no frontmatter', '# Demo\n', 'falta o frontmatter'],
    ['broken YAML', '---\nname: [\n---\n', 'não é um YAML válido'],
    ['missing version', VALID.replace('version: 1.2.3\n', ''), 'frontmatter inválido (version)'],
    ['name unlike the folder', VALID.replace('demo-skill', 'another'), 'igual ao da pasta'],
  ])('fails with a message for %s', async (_case, markdown, message) => {
    await addSkill('demo-skill', { 'SKILL.md': markdown });

    await expect(packSkills(skills, output)).rejects.toThrow(message);
  });
});

describe('parseFrontmatter', () => {
  it('reads name, description and version', () => {
    expect(parseFrontmatter(VALID)).toEqual({
      name: 'demo-skill',
      description: 'Skill fictícia.',
      version: '1.2.3',
    });
  });
});
