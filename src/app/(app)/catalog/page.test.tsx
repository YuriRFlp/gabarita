import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeCourtEntry } from '#factories/catalog';
import CourtPage, { generateMetadata } from './[courtId]/page';
import CatalogPage from './page';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getCatalog: vi.fn(),
  getCourtDetail: vi.fn(),
}));

const stop = (name: string) => () => {
  throw new Error(name);
};

vi.mock('next/navigation', () => ({
  redirect: (to: string) => stop(`redirect ${to}`)(),
  notFound: () => stop('not found')(),
}));
vi.mock('@/shared/supabase', () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock('@/modules/auth', () => ({ LOGIN_ROUTE: '/login' }));
vi.mock('@/modules/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/catalog')>()),
  getCatalog: mocks.getCatalog,
  getCourtDetail: mocks.getCourtDetail,
}));

const LISTING = {
  ok: true,
  value: { entries: [makeCourtEntry()], totals: { courts: 1, exams: 2, positions: 2 } },
};
const court = (courtId: string) => ({ params: Promise.resolve({ courtId }) });

beforeEach(() => {
  mocks.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'u1' } } });
  mocks.getCatalog.mockReset().mockResolvedValue(LISTING);
  mocks.getCourtDetail.mockReset().mockResolvedValue({ ok: true, value: makeCourtEntry() });
});

describe('SPEC-008 CA-17 — /catalog', () => {
  it('reads the catalog with the valid filters of the address', async () => {
    const searchParams = Promise.resolve({ branch: 'labor', state: 'XX' });
    render(await CatalogPage({ searchParams }));
    expect(mocks.getCatalog.mock.calls[0]?.[1]).toMatchObject({ branch: 'labor' });
    expect(mocks.getCatalog.mock.calls[0]?.[1].state).toBeUndefined();
    expect(screen.getByRole('heading', { level: 1, name: 'Catálogo' })).toBeInTheDocument();
  });

  it('sends a visitor without session to the login', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(CatalogPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      'redirect /login',
    );
    expect(mocks.getCatalog).not.toHaveBeenCalled();
  });
});

describe('SPEC-008 CA-18 — /catalog/<courtId>', () => {
  it('shows the court and uses its acronym as the title', async () => {
    render(await CourtPage(court('trt3')));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('3ª Região');
    expect(await generateMetadata(court('trt3'))).toEqual({ title: 'TRT-3' });
  });

  it('answers 404 for an unknown court and, without a query, for an invalid id', async () => {
    mocks.getCourtDetail.mockResolvedValue({ ok: true, value: null });
    await expect(CourtPage(court('inexistente'))).rejects.toThrow('not found');
    mocks.getCourtDetail.mockClear();
    await expect(CourtPage(court('../x'))).rejects.toThrow('not found');
    expect(mocks.getCourtDetail).not.toHaveBeenCalled();
  });

  it('shows the error with a retry when the load fails (CA-19)', async () => {
    mocks.getCourtDetail.mockResolvedValue({ ok: false, error: 'load_failed' });
    render(await CourtPage(court('trt3')));
    expect(screen.getByRole('link', { name: 'Tentar de novo' })).toHaveAttribute(
      'href',
      '/catalog/trt3',
    );
  });
});
