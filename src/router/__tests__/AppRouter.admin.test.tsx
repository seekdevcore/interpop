/** Os endereços do Painel chegam ao Painel e continuam fechados ao leitor. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AppRouter } from '../AppRouter';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/pages/Home', () => ({ Home: () => <p>Página inicial</p> }));
vi.mock('@/pages/Admin', () => ({
  Admin: function Admin() {
    return <p>Painel em {useLocation().pathname}</p>;
  },
}));

const PATHS = [
  '/admin',
  '/admin/usuarios',
  '/admin/usuarios/permissoes',
  '/admin/usuarios/banimentos',
  '/admin/publicacoes',
  '/admin/metricas',
];

function open(path: string, canPublish: boolean) {
  vi.mocked(useAuth).mockReturnValue({
    canPublish,
    isLoading: false,
  } as unknown as ReturnType<typeof useAuth>);
  window.history.pushState({}, '', path);
  render(<AppRouter />);
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
});

describe('AppRouter — Painel', () => {
  it.each(PATHS)('%s abre o Painel para a equipe', async (path) => {
    open(path, true);
    expect(await screen.findByText(`Painel em ${path}`)).toBeInTheDocument();
  });

  it.each(PATHS)('%s manda o leitor para a página inicial', (path) => {
    open(path, false);
    expect(screen.getByText('Página inicial')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });
});
