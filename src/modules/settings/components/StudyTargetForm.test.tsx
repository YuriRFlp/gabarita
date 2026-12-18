import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { asServerAction, serverFormActions } from '#factories/server-action';
import type { StudyTargetFormState } from '../actions/study-target-schema';
import { StudyTargetForm } from './StudyTargetForm';

type Action = (previous: StudyTargetFormState, formData: FormData) => Promise<StudyTargetFormState>;

const OPTIONS = [
  { id: 'trt2', label: 'TRT-2 (SP) · FCC 2025' },
  { id: 'trt3', label: 'TRT-3 (MG) · Fumarc 2022' },
];

const select = () => screen.getByRole('combobox', { name: 'Concurso-alvo' });
const checkbox = () =>
  screen.getByRole('checkbox', { name: 'O edital do concurso-alvo foi publicado' });

const dateField = () => screen.getByLabelText('Data da prova (opcional)');
const NOW = new Date('2026-12-17T12:00:00Z');

type Target = {
  targetExamId: string | null;
  targetNoticePublished: boolean;
  targetExamDate?: string | null;
};

function renderForm(
  target: Target = { targetExamId: null, targetNoticePublished: false },
  action: Action = vi.fn<Action>(async () => ({ status: 'idle' })),
) {
  render(
    <StudyTargetForm
      target={{ targetExamDate: null, ...target }}
      examOptions={OPTIONS}
      action={action}
      now={NOW}
    />,
  );
  return action;
}

const submittedForm = (action: Action) => vi.mocked(action).mock.calls[0]?.[1] as FormData;

describe('CA-29 — study target form', () => {
  it('offers "Nenhum" and the active exams, with the explanation as the box description', () => {
    renderForm();
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Nenhum',
      'TRT-2 (SP) · FCC 2025',
      'TRT-3 (MG) · Fumarc 2022',
    ]);
    expect(checkbox()).toHaveAccessibleDescription(
      'O plano do dia só inclui assuntos pós-edital depois que o edital do concurso-alvo for publicado.',
    );
  });

  it('starts from the saved target', () => {
    renderForm({ targetExamId: 'trt2', targetNoticePublished: true });
    expect(select()).toHaveValue('trt2');
    expect(checkbox()).toBeChecked();
    expect(checkbox()).toBeEnabled();
  });

  it('treats a saved target that is no longer active as "Nenhum"', () => {
    renderForm({ targetExamId: 'old', targetNoticePublished: true });
    expect(select()).toHaveValue('');
    expect(checkbox()).toBeDisabled();
    expect(checkbox()).not.toBeChecked();
  });

  it('disables and clears the box with "Nenhum", and enables it again with an exam', async () => {
    renderForm({ targetExamId: 'trt2', targetNoticePublished: true });
    await userEvent.selectOptions(select(), '');
    expect(checkbox()).toBeDisabled();
    expect(checkbox()).not.toBeChecked();
    await userEvent.selectOptions(select(), 'trt3');
    expect(checkbox()).toBeEnabled();
  });

  it('submits the exam and the box and shows the saved message', async () => {
    const action = renderForm(
      undefined,
      vi.fn<Action>(async () => ({ status: 'saved', message: 'Concurso-alvo salvo.' })),
    );
    await userEvent.selectOptions(select(), 'trt2');
    await userEvent.click(checkbox());
    await userEvent.click(screen.getByRole('button', { name: 'Salvar concurso-alvo' }));
    const formData = vi.mocked(action).mock.calls[0]?.[1] as FormData;
    expect(formData.get('targetExamId')).toBe('trt2');
    expect(formData.get('targetNoticePublished')).toBe('on');
    expect(await screen.findByRole('status')).toHaveTextContent('Concurso-alvo salvo.');
  });

  it('shows a server error as an alert', async () => {
    renderForm(
      undefined,
      vi.fn<Action>(async () => ({
        status: 'error',
        message: 'Não foi possível salvar o concurso-alvo. Tente de novo.',
      })),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Salvar concurso-alvo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar');
  });

  it('marks the form busy and disables the button while pending', async () => {
    let resolve: (state: StudyTargetFormState) => void = () => undefined;
    renderForm(
      undefined,
      vi.fn<Action>(() => new Promise((done) => (resolve = done))),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Salvar concurso-alvo' }));
    expect(screen.getByRole('button', { name: 'Salvar concurso-alvo' })).toBeDisabled();
    expect(select().closest('form')).toHaveAttribute('aria-busy', 'true');
    resolve({ status: 'idle' });
  });
});

describe('§ 5.4 — without JavaScript', () => {
  it('renders the form on the server as a post, not as a javascript: URL', () => {
    const actions = serverFormActions(
      <StudyTargetForm
        target={{ targetExamId: null, targetNoticePublished: false, targetExamDate: null }}
        examOptions={OPTIONS}
        action={asServerAction(vi.fn<Action>())}
        now={NOW}
      />,
    );
    expect(actions).toHaveLength(1);
    expect(actions[0]).not.toMatch(/^javascript:/);
  });

  it('SPEC-019 CA-24: keeps the date field enabled without a target, so the server answers', () => {
    const template = document.createElement('template');
    template.innerHTML = renderToString(
      <StudyTargetForm
        target={{ targetExamId: null, targetNoticePublished: false, targetExamDate: null }}
        examOptions={OPTIONS}
        action={asServerAction(vi.fn<Action>())}
        now={NOW}
      />,
    );
    const input = template.content.querySelector('input[name="targetExamDate"]');
    expect(input?.getAttribute('type')).toBe('date');
    expect(input?.hasAttribute('disabled')).toBe(false);
  });
});

describe('SPEC-019 CA-24 — exam date', () => {
  it('offers an optional date field with its explanation as the description', () => {
    renderForm({ targetExamId: 'trt2', targetNoticePublished: false });
    expect(dateField()).toHaveAttribute('type', 'date');
    expect(dateField()).toHaveAccessibleDescription(
      'Com a data, todo cartão passa por uma revisão nas 4 semanas antes da prova.',
    );
  });

  it('bounds the picker from today in Brasília to 5 years ahead', () => {
    renderForm({ targetExamId: 'trt2', targetNoticePublished: false });
    expect(dateField()).toHaveAttribute('min', '2026-12-17');
    expect(dateField()).toHaveAttribute('max', '2031-12-17');
  });

  it('lowers the picker minimum to a saved date that has passed, and only to that one', async () => {
    renderForm({
      targetExamId: 'trt2',
      targetNoticePublished: false,
      targetExamDate: '2026-12-10',
    });
    expect(dateField()).toHaveAttribute('min', '2026-12-10');

    await userEvent.clear(dateField());
    await userEvent.type(dateField(), '2026-11-01');
    expect(dateField()).toHaveAttribute('min', '2026-12-10');
  });

  it('keeps today as the minimum when a past date is typed over a future saved one', async () => {
    renderForm({
      targetExamId: 'trt2',
      targetNoticePublished: false,
      targetExamDate: '2027-03-10',
    });
    await userEvent.clear(dateField());
    await userEvent.type(dateField(), '2026-11-01');
    expect(dateField()).toHaveAttribute('min', '2026-12-17');
  });

  it('starts from the saved date', () => {
    renderForm({
      targetExamId: 'trt2',
      targetNoticePublished: false,
      targetExamDate: '2027-03-10',
    });
    expect(dateField()).toHaveValue('2027-03-10');
    expect(dateField()).toBeEnabled();
  });

  it('is disabled and empty without a target exam', () => {
    renderForm();
    expect(dateField()).toBeDisabled();
    expect(dateField()).toHaveValue('');
  });

  it('drops a saved date when the saved target is no longer offered', () => {
    renderForm({ targetExamId: 'old', targetNoticePublished: false, targetExamDate: '2027-03-10' });
    expect(dateField()).toHaveValue('');
  });

  it('clears the date when the target exam changes', async () => {
    renderForm({
      targetExamId: 'trt2',
      targetNoticePublished: false,
      targetExamDate: '2027-03-10',
    });
    await userEvent.selectOptions(select(), 'trt3');
    expect(dateField()).toHaveValue('');
    expect(dateField()).toBeEnabled();
  });

  it('submits the typed date with the target exam', async () => {
    const action = renderForm({ targetExamId: 'trt2', targetNoticePublished: false });
    await userEvent.type(dateField(), '2027-03-10');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar concurso-alvo' }));
    expect(submittedForm(action).get('targetExamDate')).toBe('2027-03-10');
  });

  it('submits an empty date after clearing it', async () => {
    const action = renderForm({
      targetExamId: 'trt2',
      targetNoticePublished: false,
      targetExamDate: '2027-03-10',
    });
    await userEvent.clear(dateField());
    await userEvent.click(screen.getByRole('button', { name: 'Salvar concurso-alvo' }));
    expect(submittedForm(action).get('targetExamDate')).toBe('');
  });

  it.each([
    'A data da prova já passou.',
    'A data da prova pode estar no máximo 5 anos à frente.',
    'Escolha o concurso-alvo antes da data.',
    'Informe uma data válida.',
  ])('shows "%s" on the field, described by it and marked invalid', async (message) => {
    renderForm(
      { targetExamId: 'trt2', targetNoticePublished: false },
      vi.fn<Action>(async () => ({
        status: 'error',
        message: 'Corrija a data da prova.',
        fieldErrors: { targetExamDate: message },
      })),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Salvar concurso-alvo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Corrija a data da prova.');
    expect(dateField()).toHaveAttribute('aria-invalid', 'true');
    expect(dateField()).toHaveAccessibleDescription(expect.stringContaining(message));
    expect(screen.getByText(message).closest('p')).toHaveClass('gb-field__error');
  });

  it('shows the clearing in the saved message', async () => {
    const message =
      'Concurso-alvo salvo. A data da prova foi apagada porque o concurso-alvo mudou.';
    renderForm(
      { targetExamId: 'trt2', targetNoticePublished: false },
      vi.fn<Action>(async () => ({ status: 'saved', message })),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Salvar concurso-alvo' }));
    expect(await screen.findByRole('status')).toHaveTextContent(message);
  });

  it('shows the notice slot at the top of the block', () => {
    render(
      <StudyTargetForm
        target={{ targetExamId: 'trt2', targetNoticePublished: false, targetExamDate: null }}
        examOptions={OPTIONS}
        action={vi.fn<Action>()}
        now={NOW}
        notice={<p>Boa prova!</p>}
      />,
    );
    expect(screen.getByText('Boa prova!')).toBeInTheDocument();
  });
});

describe('SPEC-019 CA-24 — after the action, the form keeps what was chosen', () => {
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Salvar concurso-alvo' }));

  it.each([
    ['a save', { status: 'saved', message: 'Concurso-alvo salvo.' } as const],
    [
      'a refusal',
      {
        status: 'error',
        message: 'Corrija a data da prova.',
        fieldErrors: { targetExamDate: 'A data da prova já passou.' },
      } as const,
    ],
  ])('shows the chosen exam, box and date after %s (no form reset)', async (_case, result) => {
    renderForm(
      undefined,
      vi.fn<Action>(async () => result),
    );
    await userEvent.selectOptions(select(), 'trt2');
    await userEvent.click(checkbox());
    await userEvent.type(dateField(), '2027-03-10');

    await save();
    await screen.findByText(result.message);

    expect(select()).toHaveValue('trt2');
    expect(checkbox()).toBeChecked();
    expect(checkbox()).toBeEnabled();
    expect(dateField()).toHaveValue('2027-03-10');
    expect(dateField()).toBeEnabled();
  });

  it('sends the same choice again on a second save', async () => {
    const action = renderForm(
      undefined,
      vi.fn<Action>(async () => ({ status: 'saved', message: 'Concurso-alvo salvo.' })),
    );
    await userEvent.selectOptions(select(), 'trt2');
    await save();
    await screen.findByRole('status');
    await save();

    const second = vi.mocked(action).mock.calls[1]?.[1] as FormData;
    expect(second.get('targetExamId')).toBe('trt2');
  });

  it('takes the values the server saved when the page brings them back', async () => {
    const action = vi.fn<Action>(async () => ({
      status: 'saved',
      message: 'Concurso-alvo salvo. A data da prova foi apagada porque o concurso-alvo mudou.',
    }));
    const props = { examOptions: OPTIONS, action, now: NOW };
    const { rerender } = render(
      <StudyTargetForm
        {...props}
        target={{
          targetExamId: 'trt2',
          targetNoticePublished: false,
          targetExamDate: '2027-03-10',
        }}
      />,
    );
    expect(dateField()).toHaveValue('2027-03-10');

    rerender(
      <StudyTargetForm
        {...props}
        target={{ targetExamId: 'trt3', targetNoticePublished: true, targetExamDate: null }}
      />,
    );

    expect(select()).toHaveValue('trt3');
    expect(checkbox()).toBeChecked();
    expect(dateField()).toHaveValue('');
  });
});
