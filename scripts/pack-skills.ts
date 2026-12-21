import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync, type Zippable } from 'fflate';
import { parse } from 'yaml';
import { z } from 'zod';

const SKILLS_DIR = fileURLToPath(new URL('../ai/skills', import.meta.url));
const OUTPUT_DIR = fileURLToPath(new URL('../dist/skills', import.meta.url));

// Name and description limits are the ones Claude applies to an uploaded skill.
const frontmatterSchema = z.object({
  name: z
    .string()
    .max(64)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  description: z.string().trim().min(1).max(1024),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
});

export type SkillFrontmatter = z.infer<typeof frontmatterSchema>;

/** Throws with a message in Portuguese when the SKILL.md does not open with a valid YAML block. */
export function parseFrontmatter(markdown: string): SkillFrontmatter {
  const block = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(markdown)?.[1];
  if (block === undefined) throw new Error('falta o frontmatter entre linhas "---".');
  let data: unknown;
  try {
    data = parse(block);
  } catch {
    throw new Error('o frontmatter não é um YAML válido.');
  }
  const result = frontmatterSchema.safeParse(data);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`frontmatter inválido (${fields.filter(Boolean).join(', ') || 'formato'}).`);
  }
  return result.data;
}

async function addDirectory(files: Zippable, directory: string, prefix: string): Promise<void> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await addDirectory(files, path, `${prefix}${entry.name}/`);
    else files[`${prefix}${entry.name}`] = await readFile(path);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function zipSkill(skillsDir: string, name: string): Promise<Uint8Array> {
  const directory = join(skillsDir, name);
  const entries = await readdir(directory, { withFileTypes: true });
  if (!entries.some((entry) => entry.isFile() && entry.name === 'SKILL.md')) {
    throw new Error(`Skill "${name}": falta o arquivo SKILL.md.`);
  }
  const markdown = await readFile(join(directory, 'SKILL.md'));
  let frontmatter: SkillFrontmatter;
  try {
    frontmatter = parseFrontmatter(markdown.toString('utf8'));
  } catch (error) {
    throw new Error(`Skill "${name}": ${errorMessage(error)}`);
  }
  if (frontmatter.name !== name) {
    throw new Error(`Skill "${name}": o \`name\` do frontmatter precisa ser igual ao da pasta.`);
  }
  const files: Zippable = { [`${name}/SKILL.md`]: markdown };
  if (entries.some((entry) => entry.isDirectory() && entry.name === 'examples')) {
    await addDirectory(files, join(directory, 'examples'), `${name}/examples/`);
  }
  return zipSync(files);
}

/** Writes one <name>.zip per folder of skillsDir; nothing is written when any skill is invalid. */
export async function packSkills(skillsDir: string, outputDir: string): Promise<string[]> {
  const names = (await readdir(skillsDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const archives: Array<{ path: string; bytes: Uint8Array }> = [];
  for (const name of names) {
    archives.push({
      path: join(outputDir, `${name}.zip`),
      bytes: await zipSkill(skillsDir, name),
    });
  }
  await mkdir(outputDir, { recursive: true });
  for (const { path, bytes } of archives) await writeFile(path, bytes);
  return archives.map((archive) => archive.path);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    for (const path of await packSkills(SKILLS_DIR, OUTPUT_DIR)) console.log(`Generated: ${path}`);
  } catch (error) {
    console.error(errorMessage(error));
    process.exit(1);
  }
}
