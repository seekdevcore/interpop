/**
 * O convite da newsletter nas páginas públicas e a ordem dos títulos
 * (Fatia 5 do site, F3 e F4).
 *
 * As páginas são as de verdade, com o PageLayout de verdade. O `h3` que abria
 * o rodapé fazia o axe reclamar (heading-order) onde o conteúdo só tem `h1`.
 */
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { useAuth } from '@/contexts/AuthContext';
import newsletterService from '@/services/newsletterService';
import { fakeAuth } from '@/test/auth';
import { About } from '@/pages/About';
import { Privacidade } from '@/pages/Legal/Privacidade';
import { Termos } from '@/pages/Legal/Termos';
import { Newsletter } from '@/pages/Newsletter';
import { NotFound } from '@/pages/NotFound';
import { Perfil } from '@/pages/Perfil';
import { Unsubscribe } from '@/pages/Unsubscribe';
import { PageLayout } from '../PageLayout';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/newsletterService', () => ({
  default: { subscribe: vi.fn(), unsubscribe: vi.fn() },
}));

const visitor = () =>
  vi.mocked(useAuth).mockReturnValue(fakeAuth({ user: null }));
const reader = () =>
  vi.mocked(useAuth).mockReturnValue(
    fakeAuth({
      user: {
        id: '1',
        username: 'ana',
        full_name: 'Ana Souza',
        first_name: 'Ana',
        last_name: 'Souza',
        email: 'ana@example.com',
        role: 'user',
        bio: '',
        avatar: null,
        avatar_initial: 'A',
        date_joined: '2026-01-15T12:00:00Z',
        is_banned: false,
      },
    }),
  );

beforeEach(() => {
  visitor();
  vi.mocked(newsletterService.unsubscribe).mockResolvedValue({
    data: { detail: 'Inscrição cancelada.' },
  } as Awaited<ReturnType<typeof newsletterService.unsubscribe>>);
});
afterEach(() => vi.clearAllMocks());

function show(page: ReactElement, path = '/pagina', url = path) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path={path} element={page} />
      </Routes>
    </MemoryRouter>,
  );
}
const invite = () => screen.queryByRole('region', { name: /O mundo não para/ });

async function headingFailures(container: HTMLElement) {
  const { violations } = await axe(container, {
    runOnly: { type: 'rule', values: ['heading-order'] },
  });
  return violations.flatMap((v) => v.nodes.map((n) => n.html));
}

describe('convite da newsletter no PageLayout', () => {
  it('fica entre o conteúdo e o rodapé', () => {
    show(<PageLayout>conteúdo</PageLayout>);
    const main = screen.getByRole('main');
    expect(main).toHaveTextContent('conteúdo');
    expect(main.nextElementSibling).toBe(invite());
    expect(invite()?.nextElementSibling).toBe(screen.getByRole('contentinfo'));
  });

  it('`invite={false}` tira só o convite', () => {
    show(<PageLayout invite={false}>conteúdo</PageLayout>);
    expect(invite()).toBeNull();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it.each([
    ['Sobre', <About />],
    ['Termos', <Termos />],
    ['Privacidade', <Privacidade />],
    ['404', <NotFound />],
  ])('%s: aparece, e os títulos não pulam nível', async (_, page) => {
    const { container } = show(page);
    expect(invite()).toBeInTheDocument();
    expect(await headingFailures(container)).toEqual([]);
  });

  it('Newsletter: não aparece, a página já tem o formulário dela', async () => {
    const { container } = show(<Newsletter />);
    expect(invite()).toBeNull();
    expect(await headingFailures(container)).toEqual([]);
  });

  it('Cancelar inscrição: não aparece, nem depois do resultado', async () => {
    const { container } = show(
      <Unsubscribe />,
      '/newsletter/cancelar/:token',
      '/newsletter/cancelar/abc',
    );
    expect(invite()).toBeNull();
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Inscrição cancelada' }),
      ).toBeInTheDocument(),
    );
    expect(invite()).toBeNull();
    expect(await headingFailures(container)).toEqual([]);
  });

  it('Perfil: não aparece, nem carregando', async () => {
    reader();
    const { container, unmount } = show(<Perfil />);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(invite()).toBeNull();
    expect(await headingFailures(container)).toEqual([]);
    unmount();

    vi.mocked(useAuth).mockReturnValue(
      fakeAuth({ user: null, isLoading: true }),
    );
    show(<Perfil />);
    expect(screen.getByText('Carregando…')).toBeInTheDocument();
    expect(invite()).toBeNull();
  });
});
