import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { TutoringFormState } from '../actions/form-state';
import type { Tutoring } from '../actions/get-tutoring';
import { idle, openTutoring, PREVIEW } from './tutoring-fixtures';
import { TutoringRequestView, type TutoringRequestViewProps } from './TutoringRequestView';

// jsdom has no modal dialog.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
});

function view(value: Tutoring, changes: Partial<TutoringRequestViewProps> = {}) {
  return (
    <TutoringRequestView
      result={{ ok: true, value }}
      submitAction={idle}
      confirmAction={idle}
      discardAction={idle}
      confirmDiscard={false}
      {...changes}
    />
  );
}

const imported: Tutoring = {
  kind: 'imported',
  id: 'r1',
  createdAt: new Date('2027-03-10T15:00:00Z'),
  importedAt: new Date('2027-03-10T16:00:00Z'),
  items: [],
};

const checked = openTutoring({
  pastedResponse: '{"k":1}',
  check: { ok: true, preview: PREVIEW },
});

describe('TutoringRequestView', () => {
  it('shows the numbered steps of an open tutoring (CA-23)', () => {
    render(view(openTutoring()));

    expect(screen.getByRole('heading', { level: 1, name: 'Tutoria' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Pacote para o Claude' })).toHaveTextContent(
      'Pacote fictício',
    );
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Resposta do Claude' })).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Conferir' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar/ })).not.toBeInTheDocument();
  });

  it('lists every issue and keeps the pasted text (CA-14)', () => {
    render(
      view(
        openTutoring({
          pastedResponse: 'texto colado',
          check: {
            ok: false,
            issues: [
              { order: 1, message: 'Questão 1: problema um.' },
              { order: 2, message: 'Questão 2: problema dois.' },
            ],
          },
        }),
      ),
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Questão 1: problema um.');
    expect(screen.getByRole('alert')).toHaveTextContent('Questão 2: problema dois.');
    expect(screen.getByRole('textbox')).toHaveValue('texto colado');
  });

  it('keeps the typed text when checking fails', async () => {
    const submit = vi.fn(
      async (_previous: TutoringFormState, data: FormData): Promise<TutoringFormState> => ({
        status: 'error',
        message: 'Não foi possível conferir a resposta. Tente de novo.',
        pasted: String(data.get('response')),
      }),
    );
    render(view(openTutoring(), { submitAction: submit }));

    await userEvent.type(screen.getByRole('textbox'), 'abc');
    await userEvent.click(screen.getByRole('button', { name: 'Conferir' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível conferir');
    expect(screen.getByRole('textbox')).toHaveValue('abc');
  });

  it('keeps "N cartões criados" when the page turns imported (CA-21)', async () => {
    const confirm = async (): Promise<TutoringFormState> => ({ status: 'imported', created: 1 });
    const { rerender } = render(view(checked, { confirmAction: confirm }));

    await userEvent.click(screen.getByRole('button', { name: 'Importar 2 cartões' }));
    rerender(view(imported, { confirmAction: confirm }));

    expect(await screen.findByText('1 cartão criado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para a revisão' })).toHaveAttribute(
      'href',
      '/review',
    );
  });

  it('shows an imported tutoring without the count after a reload', () => {
    render(view(imported));

    expect(screen.getByText('Tutoria importada em 10/03/2027.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para a revisão' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('asks before discarding and posts the request id (CA-18)', async () => {
    const discard = vi.fn(idle);
    render(view(checked, { discardAction: discard }));

    await userEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(discard).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Descartar tutoria' }));

    expect((discard.mock.calls[0] as unknown[])[1]).toBeInstanceOf(FormData);
  });

  it('confirms discarding on the page with ?confirm=discard', () => {
    render(view(openTutoring(), { confirmDiscard: true }));

    expect(screen.getByRole('button', { name: 'Descartar tutoria' })).toHaveAttribute(
      'type',
      'submit',
    );
    expect(screen.getByRole('link', { name: 'Cancelar' })).toHaveAttribute(
      'href',
      '/questions/tutor/r1',
    );
  });

  it('shows the discarded, unavailable and failed states', () => {
    const { rerender } = render(
      view({ kind: 'discarded', id: 'r1', createdAt: new Date('2027-03-10T15:00:00Z') }),
    );
    expect(screen.getByText('Esta tutoria foi descartada.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    rerender(view({ kind: 'unavailable', message: 'O modo API ainda não está disponível.' }));
    expect(screen.getByText('O modo API ainda não está disponível.')).toBeInTheDocument();

    rerender(view(openTutoring(), { result: { ok: false } }));
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível carregar a tutoria.');
  });
});
