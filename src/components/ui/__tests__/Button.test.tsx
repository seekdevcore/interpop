/**
 * Button: variantes.
 *
 * A variante `inverse` (fundo branco, texto azul-marinho) existe para
 * superfícies escuras: o "Inscreva-se" do rodapé e o "Assinar" da página
 * Newsletter. Com `primary` eles ficavam azul-marinho sobre azul-marinho
 * (contraste 1,1:1 e 1:1). O contraste em si é medido no navegador e fica
 * no report da Fatia 1; aqui só se garante que a variante chega ao DOM.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Button } from '../Button';

describe('Button — variantes', () => {
  it('usa primary quando nenhuma variante é passada', () => {
    render(<Button>Enviar</Button>);
    expect(screen.getByRole('button', { name: 'Enviar' })).toHaveClass(
      'btn',
      'btn--primary',
    );
  });

  it('aplica a variante inverse, para superfícies escuras', () => {
    render(<Button variant="inverse">Inscreva-se</Button>);
    const btn = screen.getByRole('button', { name: 'Inscreva-se' });
    expect(btn).toHaveClass('btn', 'btn--inverse');
    expect(btn).not.toHaveClass('btn--primary');
  });
});
