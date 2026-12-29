import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  makeCourt,
  makeCourtEntry,
  makeCourtWithoutExam,
  makeExamPosition,
} from '#factories/catalog';
import type { CourtDetail } from '../domain';
import { CourtDetailView } from './CourtDetailView';

const renderCourt = (value: CourtDetail) =>
  render(<CourtDetailView result={{ ok: true, value }} retryHref="/catalog/trt3" />);

const fact = (term: string) => screen.getByText(term, { selector: 'dt' }).nextElementSibling;

describe('SPEC-008 CA-18 — the court', () => {
  it('has the name as h1 and its sphere, branch, region, seat and states', () => {
    renderCourt(makeCourtEntry());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Tribunal Regional do Trabalho da 3ª Região',
    );
    expect(screen.getByText('Esfera federal')).toBeInTheDocument();
    expect(screen.getByText('Justiça do Trabalho')).toBeInTheDocument();
    expect(fact('Região')).toHaveTextContent('3ª Região · Sudeste');
    expect(fact('Sede')).toHaveTextContent('Belo Horizonte/MG');
    expect(fact('UFs abrangidas')).toHaveTextContent('MG');
  });

  it('describes a national court without a list of states', () => {
    renderCourt(
      makeCourtEntry({
        court: makeCourt({ judicialRegion: null, macroRegion: null, states: [], national: true }),
      }),
    );
    expect(fact('Região')).toHaveTextContent('Nacional');
    expect(fact('UFs abrangidas')).toHaveTextContent('Todo o país');
  });
});

describe('SPEC-008 CA-18 — the exams', () => {
  it('shows board, status, links and verification date of each exam, in the given order', () => {
    renderCourt(makeCourtEntry());
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent);
    expect(titles).toEqual(['Concurso com ano a definir', 'Concurso de 2022']);

    const next = screen.getByRole('region', { name: 'Concurso com ano a definir' });
    expect(next).toHaveTextContent('Banca a definir');
    expect(within(next).getByText('Previsto')).toBeInTheDocument();
    expect(within(next).queryByRole('link', { name: /Edital/ })).not.toBeInTheDocument();

    const past = screen.getByRole('region', { name: 'Concurso de 2022' });
    expect(past).toHaveTextContent('Fumarc');
    expect(past).toHaveTextContent('Conferido em 28/12/2026');
    for (const [name, href] of [
      ['Edital (abre em nova aba)', 'https://www.example.com/edital.pdf'],
      ['Fonte (abre em nova aba)', 'https://www.example.com/concursos'],
    ] as const) {
      const link = within(past).getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('shows title, level, specialty, salary with its year, exam day and program', () => {
    renderCourt(makeCourtEntry());
    const table = screen.getByRole('table', { name: 'Cargos: Concurso de 2022' });
    expect(within(table).getByRole('rowheader')).toHaveTextContent(
      'Analista Judiciário – Tecnologia da Informação',
    );
    expect(
      within(table)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Analista',
      'Tecnologia da Informação',
      expect.stringMatching(/^R\$\s13\.994,78 \(edital de 2022\)$/),
      '23/10/2022, manhã',
      'Edital próprio: 21 assuntos cobrados',
    ]);
  });

  it('marks what is still unknown and the program of the previous notice', () => {
    renderCourt(makeCourtEntry());
    const table = screen.getByRole('table', { name: 'Cargos: Concurso com ano a definir' });
    const cells = within(table)
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
    expect(cells.slice(2)).toEqual(['—', 'A definir', 'Programa do edital de 2022']);
  });

  it('shows the day alone without a shift, and a program that was not read', () => {
    const position = makeExamPosition({ examShift: null, program: { kind: 'not_read' } });
    renderCourt(makeCourtEntry({ positions: [position] }));
    expect(screen.getByRole('cell', { name: '23/10/2022' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Programa não lido' })).toBeInTheDocument();
    expect(screen.getByText('Nenhum cargo de TI registrado neste concurso.')).toBeInTheDocument();
  });
});

describe('SPEC-008 CA-16 and CA-19 — without exams or without data', () => {
  it('says until when no IT notice was found', () => {
    renderCourt(makeCourtWithoutExam());
    expect(
      screen.getByText('Não encontramos edital de TI deste tribunal até 02/12/2026.'),
    ).toBeInTheDocument();
  });

  it('offers a retry and the way back when the load fails', () => {
    render(
      <CourtDetailView result={{ ok: false, error: 'load_failed' }} retryHref="/catalog/trt3" />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar o catálogo.');
    expect(screen.getByRole('link', { name: 'Tentar de novo' })).toHaveAttribute(
      'href',
      '/catalog/trt3',
    );
    expect(screen.getByRole('link', { name: 'Catálogo' })).toHaveAttribute('href', '/catalog');
  });
});
