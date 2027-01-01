/** Os endereços do Painel chegam ao Painel e continuam fechados ao leitor. */
import { createContext, useContext } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import type { PermissionCode } from '@/services/permissionService';
import { fakeAuth } from '@/test/auth';
import { AppRouter } from '../AppRouter';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/pages/Home', () => ({ Home: () => <p>Página inicial</p> }));
vi.mock('@/pages/Admin', () => ({
  Admin: function Admin() {
    return <p>Painel em {useLocation().pathname}</p>;
  },
}));

vi.mock('@/pages/CreatePost', () => {
  function Editor() {
    return <p>Editor em {useLocation().pathname}</p>;
  }
  return { CreatePost: Editor };
});

const PATHS = [
  '/admin',
  '/admin/usuarios',
  '/admin/usuarios/permissoes',
  '/admin/usuarios/banimentos',
  '/admin/publicacoes',
  '/admin/metricas',
];

function open(path: string, permissions: PermissionCode[]) {
  vi.mocked(useAuth).mockReturnValue(
    fakeAuth({ user: { role: 'editor' }, permissions }),
  );
  window.history.pushState({}, '', path);
  render(<AppRouter />);
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
});

describe('AppRouter — Painel', () => {
  it.each(PATHS)('%s abre o Painel para a equipe', async (path) => {
    open(path, ['panel.access']);
    expect(await screen.findByText(`Painel em ${path}`)).toBeInTheDocument();
  });

  it.each(PATHS)('%s manda para o início quem não entra no Painel', (path) => {
    open(path, ['comments.create', 'articles.create']);
    expect(screen.getByText('Página inicial')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });
});

describe('AppRouter — sessão ainda carregando', () => {
  it.each(['/admin/usuarios', '/criar-publicacao'])(
    '%s espera a sessão, sem mandar para o início',
    async (path) => {
      // Um contexto, como na aplicação: quem usa a sessão se redesenha
      // sozinho quando ela muda.
      const Session = createContext(fakeAuth({}));
      vi.mocked(useAuth).mockImplementation(() => useContext(Session));
      window.history.pushState({}, '', path);
      const site = (session: ReturnType<typeof useAuth>) => (
        <Session value={session}>
          <AppRouter />
        </Session>
      );
      const { rerender } = render(site(fakeAuth({ isLoading: true })));

      expect(
        screen.getByRole('status', { name: 'Carregando' }),
      ).toBeInTheDocument();
      expect(window.location.pathname).toBe(path);

      rerender(site(fakeAuth({ user: { role: 'admin' } })));

      expect(
        await screen.findByText(new RegExp(`^(Painel|Editor) em ${path}$`)),
      ).toBeInTheDocument();
    },
  );
});

describe('AppRouter — criar e editar publicação', () => {
  const CREATE = '/criar-publicacao';
  const EDIT = '/editar-publicacao/materia';

  it.each<[string, PermissionCode]>([
    [CREATE, 'articles.create'],
    [EDIT, 'articles.manage_own'],
    [EDIT, 'articles.edit_others'],
  ])('%s abre com %s', async (path, permission) => {
    open(path, [permission]);
    expect(await screen.findByText(`Editor em ${path}`)).toBeInTheDocument();
  });

  it.each<[string, PermissionCode[]]>([
    [CREATE, ['panel.access', 'articles.manage_own', 'articles.edit_others']],
    [EDIT, ['panel.access', 'articles.create', 'articles.delete_others']],
  ])('%s não abre só com %s', (path, permissions) => {
    open(path, permissions);
    expect(screen.getByText('Página inicial')).toBeInTheDocument();
  });
});
