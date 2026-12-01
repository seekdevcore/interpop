/**
 * Política de Privacidade: o que ela tem de dizer sobre o Entrar com Google
 * (revisão de segurança do PR #79, item LGPD; ADR-048).
 *
 * - Art. 33 da LGPD: usar o botão leva os dados ao Google, fora do Brasil.
 *   A política tem de dizer que há transferência internacional e com que base.
 * - Art. 18 da LGPD: o titular pode pedir para desligar o Google da conta.
 *   Enquanto não há essa opção no perfil, o caminho é pedir à redação pelo
 *   e-mail de contato da própria política.
 */
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { LegalContent } from '../LegalContent';

const CONTACT = 'interpop.cc@gmail.com';

function sectionList(heading: RegExp): HTMLElement {
  const title = screen.getByRole('heading', { name: heading });
  let el = title.nextElementSibling;
  while (el && el.tagName !== 'UL') el = el.nextElementSibling;
  if (!el) throw new Error(`sem lista depois de ${heading}`);
  return el as HTMLElement;
}

describe('Política de Privacidade e o Entrar com Google', () => {
  it('cita a transferência internacional ao Google e a base do Art. 33', () => {
    render(<LegalContent type="privacidade" />);
    const sharing = sectionList(/5\. Compartilhamento com terceiros/);
    const item = within(sharing)
      .getByText('Google (Entrar com o Google)')
      .closest('li');
    expect(item).not.toBeNull();
    expect(item).toHaveTextContent(/transferência internacional/i);
    expect(item).toHaveTextContent(/fora do Brasil/);
    expect(item).toHaveTextContent(/Art\. 33, IX/);
    expect(item).toHaveTextContent(/Art\. 7º, V/);
  });

  it('diz como desligar o Google da conta (Art. 18)', () => {
    render(<LegalContent type="privacidade" />);
    const rights = sectionList(/8\. Seus direitos \(Art\. 18 da LGPD\)/);
    const item = within(rights).getByText('Desligar o Google').closest('li');
    expect(item).not.toBeNull();
    expect(item).toHaveTextContent(/peça à redação/);
    const link = within(item as HTMLElement).getByRole('link', {
      name: CONTACT,
    });
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining(`mailto:${CONTACT}`),
    );
    // Redefinir a senha também desliga (ADR-048, revisão G-04): a política
    // avisa, para ninguém estranhar o Google parar de entrar depois.
    expect(item).toHaveTextContent(/redefinir a senha/i);
  });
});
