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
import { Navbar } from '../Navbar';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mocked(useAuth).mockReturnValue({
  currentUser: null,
  canPublish: false,
  logout: vi.fn(),
} as unknown as ReturnType<typeof useAuth>);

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
