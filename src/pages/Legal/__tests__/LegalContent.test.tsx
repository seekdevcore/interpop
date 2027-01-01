/**
 * Política de Privacidade: o que ela tem de dizer sobre o Entrar com Google
 * (revisão de segurança do PR #79, item LGPD; ADR-048), o vídeo do YouTube na
 * página Sobre, o VLibras e o tema guardado no navegador.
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

/** O texto entre um título e o próximo. */
function sectionText(heading: RegExp): string {
  let text = '';
  for (
    let el = screen.getByRole('heading', { name: heading }).nextElementSibling;
    el && el.tagName !== 'H3';
    el = el.nextElementSibling
  )
    text += ` ${el.textContent}`;
  return text;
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

describe('Política de Privacidade e os vídeos do Sobre e das matérias (F5, ADR-061)', () => {
  it('o item 5 diz quando o YouTube recebe dados, quais e com que base', () => {
    render(<LegalContent type="privacidade" />);
    const sharing = sectionList(/5\. Compartilhamento com terceiros/);
    const item = within(sharing).getByText('YouTube (Google)').closest('li');
    expect(item).not.toBeNull();
    expect(item).toHaveTextContent(
      /só se você clicar em "Assistir ao vídeo", na página Sobre ou numa matéria\./,
    );
    expect(item).toHaveTextContent(/endereço IP/);
    expect(item).toHaveTextContent(/Antes do clique, nada é enviado/);
    expect(item).toHaveTextContent(/transferência internacional/i);
    expect(item).toHaveTextContent(/Art\. 33, IX/);
    expect(item).toHaveTextContent(/Art\. 7º, V/);
  });

  it('o item 5 diz o mesmo do Vimeo, que só aparece em matéria', () => {
    render(<LegalContent type="privacidade" />);
    const sharing = sectionList(/5\. Compartilhamento com terceiros/);
    const item = within(sharing).getByText('Vimeo').closest('li');
    expect(item).not.toBeNull();
    expect(item).toHaveTextContent(
      /só se você clicar em "Assistir ao vídeo" numa matéria/,
    );
    expect(item).toHaveTextContent(/endereço IP/);
    expect(item).toHaveTextContent(/Antes do clique, nada é enviado ao Vimeo/);
    expect(item).toHaveTextContent(/transferência internacional/i);
    expect(item).toHaveTextContent(/Art\. 33, IX/);
    expect(item).toHaveTextContent(/Art\. 7º, V/);
  });

  it('o item 6 diz o que o tocador guarda no navegador', () => {
    render(<LegalContent type="privacidade" />);
    const text = sectionText(/^6\. Cookies/);
    expect(text).toContain(
      'Na página Sobre e nas matérias, o vídeo só carrega depois do clique',
    );
    expect(text).toContain('guarda preferências na memória do seu navegador');
  });

  it('o item 6 não esconde que o Vimeo grava cookies', () => {
    render(<LegalContent type="privacidade" />);
    const text = sectionText(/^6\. Cookies/);
    expect(text).toContain('O do YouTube vem no modo sem cookies');
    expect(text).toContain('mas grava cookies de segurança');
    expect(text).toContain('o mais longo durava um ano');
  });
});

describe('Política de Privacidade e o VLibras', () => {
  it('o item 5 diz quem recebe dados, quais e com que base', () => {
    render(<LegalContent type="privacidade" />);
    const sharing = sectionList(/5\. Compartilhamento com terceiros/);
    const item = within(sharing).getByText('VLibras').closest('li');
    expect(item).not.toBeNull();
    expect(item).toHaveTextContent(/em todas as páginas/);
    expect(item).toHaveTextContent(/jsDelivr/);
    expect(item).toHaveTextContent(/endereço IP/);
    expect(item).toHaveTextContent(/o texto em que você clicar/);
    expect(item).toHaveTextContent(/transferência internacional/i);
    expect(item).toHaveTextContent(/Lei 13\.146\/2015, art\. 63/);
    expect(item).toHaveTextContent(/Art\. 33, IX/);
    expect(item).toHaveTextContent(/Art\. 7º, II/);
  });

  it('o item 6 diz o que ele guarda no navegador', () => {
    render(<LegalContent type="privacidade" />);
    expect(sectionText(/^6\. Cookies/)).toContain(
      'Se você abrir o VLibras, ele guarda as próprias preferências',
    );
  });
});

describe('Nível dos títulos (axe heading-order)', () => {
  const levels = () =>
    new Set(screen.getAllByRole('heading').map((h) => h.tagName));

  it.each(['termos', 'privacidade'] as const)(
    '"%s": h3 no diálogo, abaixo do h2 dele, e h2 na página, abaixo do h1',
    (type) => {
      const { unmount } = render(<LegalContent type={type} />);
      expect(levels()).toEqual(new Set(['H3']));
      unmount();

      render(<LegalContent type={type} headingLevel={2} />);
      expect(levels()).toEqual(new Set(['H2']));
    },
  );
});

describe('Política de Privacidade e o tema claro ou escuro (F1, ADR-057)', () => {
  it('o item 6 diz que a escolha fica só no navegador', () => {
    render(<LegalContent type="privacidade" />);
    const text = sectionText(/^6\. Cookies/);
    expect(text).toContain(
      'Se você escolher o tema claro ou escuro, a escolha fica guardada só no seu navegador (armazenamento local). Ela não é enviada para nós.',
    );
  });

  it('o item 6 diz onde fica a matéria ainda não salva e quando ela sai (ADR-061)', () => {
    render(<LegalContent type="privacidade" />);
    expect(sectionText(/^6\. Cookies/)).toContain(
      'Se você escreve matérias no Interpop, o texto ainda não salvo fica guardado só no seu navegador. Ele é apagado quando você salva, descarta a cópia ou sai da conta.',
    );
  });

  // Cada documento tem a sua data: mudar a Política não muda os Termos.
  it.each([
    ['termos', '31 de dezembro de 2026'],
    ['privacidade', '1º de janeiro de 2027'],
  ] as const)('a data em "%s" é a da última mudança dele', (type, date) => {
    render(<LegalContent type={type} />);
    expect(screen.getByText(/^Última atualização/)).toHaveTextContent(
      `Última atualização: ${date}`,
    );
  });
});
