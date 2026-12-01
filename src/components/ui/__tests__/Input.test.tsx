/**
 * Input: o erro do campo precisa chegar ao leitor de tela (WCAG 3.3.1).
 *
 * Antes, a mensagem aparecia só na tela: sem `aria-invalid` e sem ligação
 * com o campo. Quem usa leitor de tela ouvia "E-mail, editar texto" e não
 * sabia que havia erro. O cadastro em etapas mostra erros por campo, então
 * isso passa a importar em todo formulário que usa `error=`.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Input } from '../Input';

describe('Input', () => {
  it('sem erro: não marca o campo como inválido nem aponta para mensagem', () => {
    render(<Input id="email" label="E-mail" />);
    const input = screen.getByLabelText('E-mail');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('com erro: marca o campo como inválido e liga a mensagem a ele', () => {
    render(<Input id="email" label="E-mail" error="E-mail inválido." />);
    const input = screen.getByLabelText('E-mail');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'email-error');
    expect(input).toHaveAccessibleDescription('E-mail inválido.');
  });

  it('com erro e uma descrição já existente: junta as duas', () => {
    render(
      <>
        <p id="email-dica">Use o e-mail do trabalho.</p>
        <Input
          id="email"
          label="E-mail"
          aria-describedby="email-dica"
          error="E-mail inválido."
        />
      </>,
    );
    const input = screen.getByLabelText('E-mail');
    expect(input).toHaveAttribute('aria-describedby', 'email-dica email-error');
    expect(input).toHaveAccessibleDescription(
      'Use o e-mail do trabalho. E-mail inválido.',
    );
  });

  it('sem erro: repassa aria-invalid e aria-describedby de quem chama', () => {
    render(
      <Input
        id="senha"
        label="Senha"
        aria-invalid="true"
        aria-describedby="senha-erro"
      />,
    );
    const input = screen.getByLabelText('Senha');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'senha-erro');
  });
});
