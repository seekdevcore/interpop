/**
 * AboutContent: o "Falar com a redação" (Fatia 5 da réplica animada).
 *
 * Antes era "Falar com a redação →", com a seta no texto: o leitor de tela
 * lia "Falar com a redação seta para a direita". Agora é o link de seta, com
 * a seta em SVG decorativo. O mesmo conteúdo aparece em /sobre e no modal
 * "Sobre" das telas de acesso.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AboutContent } from '../AboutContent';

describe('AboutContent — "Falar com a redação"', () => {
  it('é o link de seta para frente, com o mailto da redação', () => {
    render(
      <MemoryRouter>
        <AboutContent />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Falar com a redação' });
    expect(link.getAttribute('href')).toMatch(
      /^mailto:interpop\.cc@gmail\.com/,
    );
    expect(link).toHaveClass('arrow-link', 'arrow-link--forward');
    expect(link.textContent).toBe('Falar com a redação');
    expect(
      link.querySelector('.arrow-link__icon svg[aria-hidden="true"]'),
    ).not.toBeNull();
  });
});
