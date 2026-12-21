import { describe, expect, it, vi } from 'vitest';
import { P1_ID, paperTexts, rawPaper } from '#factories/exam-papers';
import { compareBankPaper, comparePaperContent, type CompareDeps } from './compare.ts';

type Json = Record<string, unknown>;
type Paper = Json & {
  questions: Array<Json & { options: Array<Json> }>;
  stimuli: Array<Json>;
  notes?: string[];
};

const p1 = () => JSON.parse(rawPaper(P1_ID)) as Paper;

const NOTE = {
  classify: 'exam-extractor 1.0.0 · classificar · 2026-12-21',
  verify: 'exam-extractor 1.0.0 · conferir · 2026-12-21',
};

function changed(edit: (paper: Paper) => void): Paper {
  const paper = p1();
  edit(paper);
  return paper;
}

const noted = (mode: keyof typeof NOTE, edit: (paper: Paper) => void) =>
  changed((paper) => {
    edit(paper);
    paper.notes = [...(paper.notes ?? []), NOTE[mode]];
  });

const forbiddenIn = (after: Paper, mode: 'classify' | 'verify', before = p1()) => {
  const result = comparePaperContent(before, after, mode);
  return result.ok ? [] : result.forbidden;
};

describe('CA-1 — guarda no modo classify', () => {
  it('aceita assuntos, conferência manual e uma linha nova em notes', () => {
    const after = noted('classify', (paper) => {
      paper.questions[0]!.topics = [];
      paper.questions[1]!.needs_manual_check = 'Conferir a tabela';
    });

    expect(comparePaperContent(p1(), after, 'classify')).toEqual({
      ok: true,
      changed: expect.arrayContaining([
        'questions[0].topics',
        'questions[1].needs_manual_check',
        `notes[${p1().notes?.length ?? 0}]`,
      ]),
    });
  });

  it.each([
    ['questions[4].statement', (paper: Paper) => (paper.questions[4]!.statement = 'outro')],
    [
      'questions[2].options[1].text',
      (paper: Paper) => (paper.questions[2]!.options[1]!.text = 'outro'),
    ],
    ['questions[0].answer', (paper: Paper) => (paper.questions[0]!.answer = 'C')],
    ['stimuli[0].text', (paper: Paper) => (paper.stimuli[0]!.text = 'outro')],
    ['sources', (paper: Paper) => (paper.sources = [])],
    ['questions', (paper: Paper) => paper.questions.pop()],
    ['questions', (paper: Paper) => paper.questions.push(paper.questions[0]!)],
  ])('recusa mudança em %s', (path, edit) => {
    expect(forbiddenIn(changed(edit), 'classify')).toContain(path);
  });

  it('recusa questões em outra ordem', () => {
    const after = changed((paper) => paper.questions.reverse());

    expect(forbiddenIn(after, 'classify')).toContain('questions[0].statement');
  });

  it.each([
    ['apagada', ['primeira']],
    ['alterada', ['primeira', 'mudada', 'terceira']],
  ])('recusa linha de notes %s', (_case, notes) => {
    const before = changed((paper) => (paper.notes = ['primeira', 'segunda']));
    const after = changed((paper) => (paper.notes = notes));

    expect(forbiddenIn(after, 'classify', before)).toContain('notes');
  });
});

describe('CA-1 — marca de conferência e linha da skill', () => {
  const marked = changed((paper) => (paper.questions[0]!.needs_manual_check = 'Tabela'));

  it('aceita acrescentar ao motivo já escrito', () => {
    const after = noted('classify', (p) => (p.questions[0]!.needs_manual_check = 'Tabela; figura'));

    expect(comparePaperContent(marked, after, 'classify')).toMatchObject({ ok: true });
  });

  it.each([null, '', 'Outro motivo'])('recusa trocar o motivo por %j', (value) => {
    const after = noted('classify', (paper) => (paper.questions[0]!.needs_manual_check = value));

    expect(forbiddenIn(after, 'classify', marked)).toEqual(['questions[0].needs_manual_check']);
  });

  it.each([
    ['sem linha nova', p1()],
    ['com linha de outro formato', changed((paper) => (paper.notes = ['conferido']))],
    ['com a linha do outro modo', noted('verify', () => {})],
  ])('recusa %s', (_case, after) => {
    expect(forbiddenIn(after, 'classify')).toContain('notes: falta a linha da skill');
  });
});

describe('CA-1 — chave que imita um caminho', () => {
  it('recusa a chave literal com o nome de um campo permitido', () => {
    const after = changed((paper) => (paper['questions[0].topics'] = 'injetado'));

    expect(forbiddenIn(after, 'classify')).toContain('(arquivo): chave inválida');
  });
});

describe('CA-2 — guarda no modo verify', () => {
  it('aceita fonte, gabarito, situação e conferência manual', () => {
    const after = noted('verify', (paper) => {
      paper.sources = [];
      paper.answer_key = { status: 'preliminar' };
      Object.assign(paper.questions[0]!, {
        answer: null,
        answer_changed_from: 'B',
        status: 'anulada',
        status_note: 'nota',
        needs_manual_check: 'conferir',
      });
    });

    expect(comparePaperContent(p1(), after, 'verify')).toMatchObject({ ok: true });
  });

  it.each([
    ['questions[0].topics', (paper: Paper) => (paper.questions[0]!.topics = [])],
    ['questions[0].statement', (paper: Paper) => (paper.questions[0]!.statement = 'outro')],
    ['questions[0].options[0].text', (p: Paper) => (p.questions[0]!.options[0]!.text = 'outro')],
    ['questions[0].command', (paper: Paper) => (paper.questions[0]!.command = 'outro')],
    ['stimuli[0].title', (paper: Paper) => (paper.stimuli[0]!.title = 'outro')],
  ])('recusa mudança em %s', (path, edit) => {
    expect(forbiddenIn(changed(edit), 'verify')).toContain(path);
  });
});

const ARGS = ['--bank', '/banco', '--paper', P1_ID, '--before', '/banco/antes.json'];

function setup(after: string, args = [...ARGS, '--mode', 'classify']) {
  const lines: string[] = [];
  const deps = {
    args,
    repoRoot: '/repo',
    isVersioned: vi.fn(async () => false),
    listPapers: vi.fn(async () => [P1_ID]),
    readFile: vi.fn(async (path: string) =>
      path.endsWith('antes.json') ? rawPaper(P1_ID) : after,
    ),
    log: (line: string) => lines.push(line),
  } satisfies CompareDeps;
  return { deps, lines };
}

describe('CA-3 — linha de comando', () => {
  it('termina com 0 quando só mudaram campos permitidos', async () => {
    const after = JSON.stringify(noted('classify', (paper) => (paper.questions[0]!.topics = [])));
    const { deps, lines } = setup(after);

    expect(await compareBankPaper(deps)).toBe(0);
    expect(lines[0]).toBe('Só mudaram campos permitidos: 2');
  });

  it('lista os caminhos proibidos sem mostrar texto da prova', async () => {
    const after = JSON.stringify(
      changed((paper) => {
        paper.questions[0]!.statement = 'texto trocado';
        paper.stimuli[0]!.text = 'texto trocado';
      }),
    );
    const { deps, lines } = setup(after);

    expect(await compareBankPaper(deps)).toBe(1);
    const output = lines.join('\n');
    expect(output).toContain('Proibido: questions[0].statement');
    for (const text of [...paperTexts(P1_ID), 'texto trocado']) expect(output).not.toContain(text);
  });

  it.each([
    ['sem --before', ['--bank', '/banco', '--paper', P1_ID, '--mode', 'classify']],
    ['sem --mode', ARGS],
    ['com modo desconhecido', [...ARGS, '--mode', 'apagar']],
    ['com argumento desconhecido', [...ARGS, '--mode', 'verify', '--force', 'sim']],
  ])('mostra o uso %s', async (_case, args) => {
    const { deps, lines } = setup(rawPaper(P1_ID), args);

    expect(await compareBankPaper(deps)).toBe(1);
    expect(lines[0]).toMatch(/^Uso:/);
    expect(deps.readFile).not.toHaveBeenCalled();
  });

  it('recusa o próprio arquivo da prova como cópia anterior', async () => {
    const own = `/banco/papers/${P1_ID}.json`;
    const args = ['--bank', '/banco', '--paper', P1_ID, '--before', own, '--mode', 'classify'];
    const { deps, lines } = setup(rawPaper(P1_ID), args);

    expect(await compareBankPaper(deps)).toBe(1);
    expect(lines[0]).toContain('cópia feita antes da edição');
    expect(deps.readFile).not.toHaveBeenCalled();
  });

  it('recusa pasta do banco versionada', async () => {
    const { deps, lines } = setup(rawPaper(P1_ID));
    deps.isVersioned.mockResolvedValue(true);

    expect(await compareBankPaper(deps)).toBe(1);
    expect(lines[0]).toContain('ADR-025');
    expect(deps.readFile).not.toHaveBeenCalled();
  });

  it('lista as provas disponíveis quando o id não existe', async () => {
    const args = ['--bank', '/banco', '--paper', 'x', '--before', 'a', '--mode', 'verify'];
    const { deps, lines } = setup(rawPaper(P1_ID), args);

    expect(await compareBankPaper(deps)).toBe(1);
    expect(lines[0]).toBe(`Prova não encontrada: x. Disponíveis: ${P1_ID}.`);
  });

  it('diz qual arquivo não é JSON', async () => {
    const { deps, lines } = setup('{ quebrado');

    expect(await compareBankPaper(deps)).toBe(1);
    expect(lines).toEqual([`Não foi possível ler /banco/papers/${P1_ID}.json como JSON.`]);
  });
});
