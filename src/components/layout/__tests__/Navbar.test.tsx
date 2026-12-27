/**
 * Navbar: movimento dos botões de quem não entrou (Fatia 6a, ADR-050).
 *
 * "Entrar" ganha o preenchimento circular que nasce do cursor; "Criar conta"
 * ganha a mola no clique. Vale no topo e no menu do celular.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import type { PermissionCode } from '@/services/permissionService';
import { fakeAuth } from '@/test/auth';
import { Navbar } from '../Navbar';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mocked(useAuth).mockReturnValue(fakeAuth({ user: null }));

function expectMotion(scope: HTMLElement) {
  const entrar = within(scope).getByRole('button', { name: 'Entrar' });
  expect(entrar).toHaveClass('btn--outline', 'btn--mo');
  expect(entrar.querySelector('.btn__fill')).toHaveAttribute(
    'aria-hidden',
    'true',
  );

  const criar = within(scope).getByRole('button', { name: 'Criar conta' });
  expect(criar).toHaveClass('btn--primary', 'btn--mo');
  expect(criar.querySelector('.btn__fill')).toBeNull();
}

describe('Navbar — movimento dos botões de acesso', () => {
  it('no topo: Entrar preenche, Criar conta tem mola', () => {
    const { container } = render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    );
    expectMotion(container.querySelector<HTMLElement>('.navbar__actions')!);
  });

  it('no menu do celular: o mesmo', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    expectMotion(screen.getByRole('dialog', { name: 'Menu mobile' }));
  });
});

describe('Navbar — link do Painel', () => {
  const open = (permissions: PermissionCode[]) => {
    vi.mocked(useAuth).mockReturnValue(
      fakeAuth({ user: { role: 'editor', full_name: 'Ana' }, permissions }),
    );
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    );
    return screen.queryByRole('link', { name: 'Painel Admin' });
  };

  it('aparece com "Entrar no Painel"', () => {
    expect(open(['panel.access'])).toBeInTheDocument();
  });

  it('não aparece sem ela, seja qual for o cargo', () => {
    expect(open(['articles.create'])).toBeNull();
  });
});
