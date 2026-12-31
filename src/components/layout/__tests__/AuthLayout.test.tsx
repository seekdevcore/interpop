/**
 * Moldura das telas de acesso (Fatia 2 da réplica animada).
 *
 * Regressões cobertas:
 * - Sai o "Voltar ao início" (réplica v7, `patch_logo_home.py`). O caminho
 *   para o início passa a ser o logo: no computador, o do painel da marca;
 *   no celular (painel escondido), um logo no topo do formulário.
 * - O logo do painel era um link dentro de `aria-hidden="true"`: o leitor de
 *   tela não o via, mas o Tab chegava nele (axe: `aria-hidden-focus`). Agora
 *   só a decoração do painel fica escondida.
 *
 * O que é CSS (centralização do título, qual logo aparece em cada largura,
 * anel de foco branco) não se mede no jsdom e fica no report.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import { AuthLayout } from '../AuthLayout';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

function renderLayout() {
  return render(
    <MemoryRouter>
      <AuthLayout heading="Entrar" subheading="Bem-vindo de volta.">
        <p>formulário</p>
      </AuthLayout>
    </MemoryRouter>,
  );
}

describe('AuthLayout — caminho para o início', () => {
  it('não tem mais o link "Voltar ao início"', () => {
    renderLayout();
    expect(screen.queryByText(/voltar ao início/i)).not.toBeInTheDocument();
  });

  it('os dois logos (painel e topo do celular) são links para / com nome acessível', () => {
    renderLayout();
    const links = screen.getAllByRole('link', {
      name: 'Interpop — página inicial',
    });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute('href', '/');
      expect(link).not.toHaveAttribute('tabindex', '-1');
    }
  });

  it('a imagem do logo é decorativa: o nome vem só do link', () => {
    renderLayout();
    for (const link of screen.getAllByRole('link', {
      name: 'Interpop — página inicial',
    })) {
      expect(link.querySelector('img')).toHaveAttribute('alt', '');
    }
  });
});

describe('AuthLayout — painel da marca', () => {
  it('a decoração continua fora da árvore de acessibilidade', () => {
    renderLayout();
    const tagline = screen.getByText('"O mundo acontece aqui."');
    expect(tagline.closest('[aria-hidden="true"]')).not.toBeNull();
    const credit = screen.getByText('Desenvolvido por');
    expect(credit.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('o logo do painel não fica dentro de um bloco aria-hidden', () => {
    const { container } = renderLayout();
    const brandLogo = container.querySelector('.auth-layout__logo');
    expect(brandLogo).not.toBeNull();
    expect(brandLogo!.closest('[aria-hidden="true"]')).toBeNull();
  });
});

describe('AuthLayout — cabeçalho', () => {
  it('mostra o título como h1 e a frase logo abaixo', () => {
    renderLayout();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Entrar' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Bem-vindo de volta.')).toBeInTheDocument();
  });

  it('título e formulário ficam no <main>; o rodapé, fora dele', () => {
    renderLayout();
    const main = screen.getByRole('main');
    expect(main).toContainElement(
      screen.getByRole('heading', { level: 1, name: 'Entrar' }),
    );
    expect(main).toContainElement(screen.getByText('formulário'));
    expect(main).not.toContainElement(
      screen.getByRole('button', { name: 'Termos' }),
    );
  });

  it('o painel da marca é o cabeçalho da página, com o logo dentro', () => {
    const { container } = renderLayout();
    expect(screen.getByRole('banner')).toContainElement(
      container.querySelector<HTMLElement>('.auth-layout__logo'),
    );
  });

  it('não tem violações do axe', async () => {
    const { container } = renderLayout();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AuthLayout — variante de etapas', () => {
  it('sem variante: só a classe base', () => {
    const { container } = renderLayout();
    expect(container.firstElementChild).toHaveClass('auth-layout');
    expect(container.firstElementChild).not.toHaveClass('auth-layout--steps');
  });

  it('variant="steps" marca a moldura para o topo fixo do cadastro', () => {
    const { container } = render(
      <MemoryRouter>
        <AuthLayout heading="Criar conta" subheading="x" variant="steps">
          <p>formulário</p>
        </AuthLayout>
      </MemoryRouter>,
    );
    expect(container.firstElementChild).toHaveClass(
      'auth-layout',
      'auth-layout--steps',
    );
  });
});
