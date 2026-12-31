/**
 * PasswordChecklist: cada item diz qual regra é, para o CSS do cadastro
 * pôr a regra longa (caractere especial) na linha toda quando a lista
 * vira duas colunas.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PASSWORD_RULES } from '@/utils/passwordRules';
import { PasswordChecklist } from '../PasswordChecklist';

describe('PasswordChecklist', () => {
  it('cada item leva o id da regra em data-rule', () => {
    render(<PasswordChecklist value="" />);
    const items = screen.getAllByRole('listitem');
    expect(items.map((li) => li.dataset.rule)).toEqual(
      PASSWORD_RULES.map((r) => r.id),
    );
  });

  // A quebra de linha em si só se vê no navegador (o jsdom não calcula
  // layout); aqui, que os símbolos ficam num trecho próprio.
  it('os símbolos aceitos ficam num trecho só, que o CSS não deixa partir', () => {
    const { container } = render(<PasswordChecklist value="" />);
    const symbols = container.querySelectorAll('.pw-checklist__symbols');
    expect(symbols).toHaveLength(1);
    expect(symbols[0]).toHaveTextContent('(@$!%*?&#)');
    expect(symbols[0].closest('li')).toHaveTextContent(
      'Contém caractere especial (@$!%*?&#)',
    );
  });

  it('o leitor de tela ouve a regra com os símbolos e o estado', () => {
    const { rerender } = render(<PasswordChecklist value="" />);
    expect(
      screen.getByRole('listitem', {
        name: 'Contém caractere especial (@$!%*?&#): pendente',
      }),
    ).toBeInTheDocument();
    rerender(<PasswordChecklist value="#" />);
    expect(
      screen.getByRole('listitem', {
        name: 'Contém caractere especial (@$!%*?&#): cumprido',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('listitem', { name: 'Contém número: pendente' }),
    ).toBeInTheDocument();
  });
});
