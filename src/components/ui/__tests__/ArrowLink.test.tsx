/**
 * ArrowLink: o "link de seta" (Fatia 5 da réplica animada).
 *
 * Um componente só para "Voltar ao site", "Painel Admin", "Ver todas" e
 * "Falar com a redação". Antes eram quatro estilos soltos: dois <button>
 * que só navegavam e dois links com "→" no texto, que o leitor de tela lê
 * como "seta para a direita".
 *
 * Aparência (pílula, seta num círculo, 40px de altura, seta que anda 3px no
 * hover) é medida no Chromium e fica no report; o jsdom não calcula layout.
 */
import type { ReactNode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import { ArrowLink } from '../ArrowLink';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

const GLYPH = /[←→]/;

function inRouter(ui: ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('ArrowLink — destino', () => {
  it('com `to`, é um link interno do roteador', () => {
    inRouter(
      <ArrowLink to="/noticias" direction="forward">
        Ver todas
      </ArrowLink>,
    );
    const link = screen.getByRole('link', { name: 'Ver todas' });
    expect(link).toHaveAttribute('href', '/noticias');
  });

  it('com `href`, é um <a> comum e não precisa de roteador', () => {
    render(
      <ArrowLink href="mailto:redacao@example.com" direction="forward">
        Falar com a redação
      </ArrowLink>,
    );
    const link = screen.getByRole('link', { name: 'Falar com a redação' });
    expect(link).toHaveAttribute('href', 'mailto:redacao@example.com');
  });
});

describe('ArrowLink — seta', () => {
  it('back: a seta vem antes do texto', () => {
    inRouter(
      <ArrowLink to="/" direction="back">
        Voltar ao site
      </ArrowLink>,
    );
    const link = screen.getByRole('link', { name: 'Voltar ao site' });
    expect(link).toHaveClass('arrow-link', 'arrow-link--back');
    const [first, second] = Array.from(link.children);
    expect(first).toHaveClass('arrow-link__icon');
    expect(second).toHaveTextContent('Voltar ao site');
  });

  it('forward: a seta vem depois do texto', () => {
    inRouter(
      <ArrowLink to="/noticias" direction="forward">
        Ver todas
      </ArrowLink>,
    );
    const link = screen.getByRole('link', { name: 'Ver todas' });
    expect(link).toHaveClass('arrow-link', 'arrow-link--forward');
    const [first, second] = Array.from(link.children);
    expect(first).toHaveTextContent('Ver todas');
    expect(second).toHaveClass('arrow-link__icon');
  });

  it.each(['back', 'forward'] as const)(
    '%s: a seta é SVG decorativo, fora do nome acessível',
    (direction) => {
      inRouter(
        <ArrowLink to="/" direction={direction}>
          Ir
        </ArrowLink>,
      );
      const link = screen.getByRole('link', { name: 'Ir' });
      expect(link.textContent).not.toMatch(GLYPH);
      const icon = link.querySelector('.arrow-link__icon');
      expect(icon).toHaveAttribute('aria-hidden', 'true');
      expect(icon?.querySelector('svg')).not.toBeNull();
    },
  );
});

describe('ArrowLink — superfície e props', () => {
  it('onDark marca a variante para fundo escuro', () => {
    inRouter(
      <>
        <ArrowLink to="/" direction="back" onDark>
          Escuro
        </ArrowLink>
        <ArrowLink to="/" direction="back">
          Claro
        </ArrowLink>
      </>,
    );
    expect(screen.getByRole('link', { name: 'Escuro' })).toHaveClass(
      'arrow-link--on-dark',
    );
    expect(screen.getByRole('link', { name: 'Claro' })).not.toHaveClass(
      'arrow-link--on-dark',
    );
  });

  it('repassa className, aria-label e onClick sem perder as classes próprias', async () => {
    const onClick = vi.fn();
    inRouter(
      <ArrowLink
        to="/noticias"
        direction="forward"
        className="home-news__see-all"
        aria-label="Ver todas as notícias do header"
        onClick={onClick}
      >
        Ver todas
      </ArrowLink>,
    );
    const link = screen.getByRole('link', {
      name: 'Ver todas as notícias do header',
    });
    expect(link).toHaveClass('arrow-link', 'home-news__see-all');
    await userEvent.click(link);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('sem violações do axe nas duas direções e nas duas superfícies', async () => {
    const { container } = inRouter(
      <>
        <ArrowLink to="/" direction="back">
          Painel Admin
        </ArrowLink>
        <ArrowLink to="/" direction="back" onDark>
          Voltar ao site
        </ArrowLink>
        <ArrowLink href="mailto:a@example.com" direction="forward">
          Falar com a redação
        </ArrowLink>
      </>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
