import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from './page';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  redirect: vi.fn(),
  getExamDateNotice: vi.fn(),
}));

vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/shared/supabase', () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock('@/modules/auth', () => ({ LOGIN_ROUTE: '/login' }));
vi.mock('@/modules/settings', async () => {
  const { ExamDateNotice } = await import('@/modules/settings/components/ExamDateNotice');
  return { getExamDateNotice: mocks.getExamDateNotice, ExamDateNotice };
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
  mocks.getExamDateNotice.mockResolvedValue(null);
});

describe('HomePage — SPEC-019 CA-25', () => {
  it('keeps one h1 "Início" and shows no notice without one', async () => {
    render(await HomePage());
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Início');
    expect(screen.queryByText(/prova/)).not.toBeInTheDocument();
  });

  it('shows the notice after the exam with the link to the settings, before the text', async () => {
    mocks.getExamDateNotice.mockResolvedValue({
      phase: 'after_exam',
      examDate: '2027-03-10',
      daysLeft: -1,
    });
    render(await HomePage());
    const notice = screen.getByText(
      'A prova de 10/03/2027 já passou. Atualize o concurso-alvo ou a data.',
    );
    expect(screen.getByRole('link', { name: 'Ir para Configurações' })).toHaveAttribute(
      'href',
      '/settings',
    );
    const text = screen.getByText('Os módulos de estudo aparecem aqui conforme forem entregues.');
    expect(notice.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mocks.getExamDateNotice).toHaveBeenCalledWith(expect.anything(), 'u1', expect.any(Date));
  });

  it('redirects to the login without a session', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    mocks.redirect.mockImplementation(() => {
      throw new Error('NEXT_REDIRECT');
    });
    await expect(HomePage()).rejects.toThrow('NEXT_REDIRECT');
    expect(mocks.redirect).toHaveBeenCalledWith('/login');
  });
});
