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
});
