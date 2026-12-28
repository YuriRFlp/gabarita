import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { formError, INITIAL_FORM_STATE } from '../actions/form-state';
import { externalResults } from './external-results-fixtures';
import { ExternalResultForm, type ExternalResultAction } from './ExternalResultForm';

function renderForm(
  action: ExternalResultAction = vi.fn<ExternalResultAction>(async () => INITIAL_FORM_STATE),
  changes: Parameters<typeof externalResults>[0] = {},
) {
  const data = externalResults(changes);
  return render(
    <ExternalResultForm
      topics={data.topics}
      examBoards={data.examBoards}
      platforms={data.platforms}
      defaults={data.defaults}
      action={action}
    />,
  );
}

describe('ExternalResultForm — CA-55', () => {
  it('has no statement, option or commentary field', () => {
    renderForm();

    expect(screen.queryByLabelText(/enunciado/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/alternativa/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/coment/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /enunciado|coment/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Questões resolvidas')).toBeInTheDocument();
    expect(screen.getByLabelText('Acertos')).toBeInTheDocument();
  });

  it('sends the typed values to the action received as a prop', async () => {
    const user = userEvent.setup();
    const action = vi.fn<ExternalResultAction>(async () => INITIAL_FORM_STATE);
    renderForm(action);

    await user.selectOptions(screen.getByLabelText('Assunto'), 'redes');
    await user.selectOptions(screen.getByLabelText('Banca'), 'cesp');
    await user.type(screen.getByLabelText('Plataforma (opcional)'), 'Plataforma Nova');
    await user.type(screen.getByLabelText('Questões resolvidas'), '20');
    await user.type(screen.getByLabelText('Acertos'), '15');
    await user.click(screen.getByRole('button', { name: 'Registrar resultado' }));

    expect(action).toHaveBeenCalledTimes(1);
    const data = action.mock.calls[0]![1];
    expect(Object.fromEntries(data)).toEqual({
      topicId: 'redes',
      examBoardId: 'cesp',
      platform: 'Plataforma Nova',
      questionCount: '20',
      correctCount: '15',
      guessedCorrectCount: '0',
      answeredOn: '2026-03-10',
    });
  });

  it('shows the error as role="alert" with focus on the notice', async () => {
    const user = userEvent.setup();
    const action = vi.fn<ExternalResultAction>(async () =>
      formError('Corrija os campos destacados.'),
    );
    renderForm(action);

    await user.type(screen.getByLabelText('Questões resolvidas'), '10');
    await user.type(screen.getByLabelText('Acertos'), '5');
    await user.click(screen.getByRole('button', { name: 'Registrar resultado' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Corrija os campos destacados.');
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it('keeps what was typed and shows the field error', async () => {
    const user = userEvent.setup();
    const action = vi.fn<ExternalResultAction>(async () =>
      formError(
        'Corrija os campos destacados.',
        { correctCount: 'Acertos não pode passar de questões resolvidas' },
        {
          topicId: 'redes',
          examBoardId: 'cesp',
          platform: 'Plataforma Nova',
          questionCount: '10',
          correctCount: '12',
          guessedCorrectCount: '2',
          answeredOn: '2026-03-05',
        },
      ),
    );
    renderForm(action);

    await user.type(screen.getByLabelText('Questões resolvidas'), '10');
    await user.type(screen.getByLabelText('Acertos'), '5');
    await user.click(screen.getByRole('button', { name: 'Registrar resultado' }));
    await screen.findByRole('alert');

    expect(screen.getByLabelText('Assunto')).toHaveValue('redes');
    expect(screen.getByLabelText('Banca')).toHaveValue('cesp');
    expect(screen.getByLabelText('Plataforma (opcional)')).toHaveValue('Plataforma Nova');
    expect(screen.getByLabelText('Questões resolvidas')).toHaveValue(10);
    expect(screen.getByLabelText('Acertos')).toHaveValue(12);
    expect(screen.getByLabelText(/Dos acertos, quantos foram no chute/)).toHaveValue(2);
    expect(screen.getByLabelText('Resolvidas em')).toHaveValue('2026-03-05');
    expect(screen.getByText('Acertos não pode passar de questões resolvidas')).toBeInTheDocument();
  });
});

describe('ExternalResultForm — CA-59', () => {
  it('puts "Não informada" first in Banca, selected by default', () => {
    renderForm();

    const options = within(screen.getByLabelText('Banca')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Não informada',
      'FCC',
      'Cebraspe',
    ]);
    expect(screen.getByLabelText('Banca')).toHaveValue('');
  });

  it('selects the topic from defaults.topicId', () => {
    renderForm(undefined, {
      defaults: { topicId: 'bd', answeredOn: '2026-03-10' },
    });

    expect(screen.getByLabelText('Assunto')).toHaveValue('bd');
  });

  it('selects the first topic when defaults.topicId is null', () => {
    renderForm();

    expect(screen.getByLabelText('Assunto')).toHaveValue('redes');
  });

  it('fills the date with the received default', () => {
    renderForm();

    expect(screen.getByLabelText('Resolvidas em')).toHaveValue('2026-03-10');
  });

  it('links the platform field to a datalist of known platforms', () => {
    const { container } = renderForm();

    const input = screen.getByLabelText('Plataforma (opcional)');
    expect(input).toHaveAttribute('list', 'external-platforms');
    const values = Array.from(container.querySelectorAll('datalist#external-platforms option')).map(
      (option) => option.getAttribute('value'),
    );
    expect(values).toEqual(['Plataforma Fictícia', 'Outra Plataforma']);
  });

  it('starts with guesses at zero', () => {
    renderForm();

    expect(screen.getByLabelText(/Dos acertos, quantos foram no chute/)).toHaveValue(0);
  });
});
