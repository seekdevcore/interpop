/**
 * ButtonLink: link com cara de botão e o mesmo movimento do Button
 * (Fatia 6a, ADR-050). Navegação continua sendo link, não `<button>`.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  gsapClock,
  setBox,
  stubMotionMedia,
  unstubMotionMedia,
} from '@/test/motion';
import { ButtonLink } from '../ButtonLink';

function renderLink(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('ButtonLink — marcação', () => {
  it('sem movimento, é o link com as classes do botão', () => {
    renderLink(
      <ButtonLink to="/noticias" variant="outline" size="lg">
        Ver todas
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Ver todas' });
    expect(link).toHaveAttribute('href', '/noticias');
    expect(link).toHaveClass('btn', 'btn--outline', 'btn--lg');
    expect(link).not.toHaveClass('btn--mo');
    expect(link.innerHTML).toBe('Ver todas');
  });

  it('com fill, tem a camada escondida e o rótulo', () => {
    renderLink(
      <ButtonLink to="/noticias" variant="outline" fill>
        Ver todas
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Ver todas' });
    expect(link).toHaveClass('btn--mo', 'btn--fill-on');
    expect(link.firstElementChild).toHaveClass('btn__fill');
    expect(link.querySelector('.btn__label')).toHaveTextContent('Ver todas');
  });

  it('repassa className e aria-label', () => {
    renderLink(
      <ButtonLink to="/" spring className="extra" aria-label="Início">
        Ir
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Início' });
    expect(link).toHaveClass('btn', 'btn--primary', 'btn--md', 'extra');
  });
});

describe('ButtonLink — com movimento', () => {
  let clock: Awaited<ReturnType<typeof gsapClock>>;
  beforeEach(async () => {
    stubMotionMedia();
    clock = await gsapClock();
    clock.fast();
  });
  afterEach(() => {
    clock.reset();
    unstubMotionMedia();
  });

  it('o preenchimento cresce com o mouse', async () => {
    renderLink(
      <ButtonLink to="/noticias" variant="outline" fill>
        Ver todas
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Ver todas' });
    setBox(link, { width: 200, height: 48 });
    fireEvent.pointerEnter(link, {
      pointerType: 'mouse',
      clientX: 100,
      clientY: 24,
    });
    await waitFor(() => expect(link).toHaveAttribute('data-filled'));
  });

  it('a mola encolhe ao apertar', async () => {
    renderLink(
      <ButtonLink to="/" spring>
        Ir
      </ButtonLink>,
    );
    const link = screen.getByRole('link', { name: 'Ir' });
    fireEvent.pointerDown(link, { pointerType: 'mouse' });
    await waitFor(() =>
      expect(clock.gsap.getProperty(link, 'scale')).toBeCloseTo(0.94, 2),
    );
  });
});
