/**
 * Botão "Continuar com o Google" (Fatia 3b, ADR-048).
 *
 * - Sem VITE_GOOGLE_CLIENT_ID não aparece nada: nem botão, nem aviso, nem
 *   divisor, nem o script do Google.
 * - Com a variável: um espaço de altura fixa para o botão (o script chega
 *   depois sem empurrar a tela), o aviso dos Termos com 2 links e o
 *   divisor "ou entre com seu e-mail".
 * - O botão é o oficial do Google (renderButton): contorno, pílula, pt-BR,
 *   largura do espaço entre 200 e 400 px.
 */
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import {
  FAKE_BUTTON_LABEL,
  installFakeGoogle,
  uninstallFakeGoogle,
} from '@/test/googleIdentity';
import { resetTheme } from '@/test/theme';
import { setTheme } from '@/theme/theme';
import { GoogleSignIn } from '../GoogleSignIn';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}
expect.extend({ toHaveNoViolations });

const SRC = 'https://accounts.google.com/gsi/client';
const CLIENT_ID = 'teste.apps.googleusercontent.com';

// O jsdom não mede nada (clientWidth = 0). O espaço do botão "tem" 358 px.
let slotWidth = 358;
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get() {
      return (this as HTMLElement).classList.contains('google-signin__slot')
        ? slotWidth
        : 0;
    },
  });
});

beforeEach(() => {
  slotWidth = 358;
  document.head
    .querySelectorAll(`script[src="${SRC}"]`)
    .forEach((s) => s.remove());
});

afterEach(() => {
  vi.unstubAllEnvs();
  uninstallFakeGoogle();
  resetTheme();
});

function renderButton(props: Partial<Parameters<typeof GoogleSignIn>[0]> = {}) {
  const onCredential = vi.fn();
  const utils = render(
    <MemoryRouter>
      <GoogleSignIn onCredential={onCredential} {...props} />
    </MemoryRouter>,
  );
  return { onCredential, ...utils };
}

describe('GoogleSignIn sem VITE_GOOGLE_CLIENT_ID', () => {
  it('não mostra nada e não pede o script do Google', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    const fake = installFakeGoogle();
    const { container } = renderButton();
    expect(container).toBeEmptyDOMElement();
    expect(fake.renderButton).not.toHaveBeenCalled();
    expect(fake.initialize).not.toHaveBeenCalled();
    expect(document.querySelector(`script[src="${SRC}"]`)).toBeNull();
  });
});

describe('GoogleSignIn com VITE_GOOGLE_CLIENT_ID', () => {
  beforeEach(() => vi.stubEnv('VITE_GOOGLE_CLIENT_ID', CLIENT_ID));

  it('desenha o botão oficial: contorno, pílula, pt-BR, largura do espaço', async () => {
    const fake = installFakeGoogle();
    const { container } = renderButton();
    expect(
      await screen.findByRole('button', { name: FAKE_BUTTON_LABEL }),
    ).toBeInTheDocument();

    expect(fake.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: CLIENT_ID }),
    );
    const [parent, options] = fake.renderButton.mock.calls[0];
    expect(container.querySelector('.google-signin__slot')).toContainElement(
      parent,
    );
    expect(options).toEqual({
      type: 'standard',
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      logo_alignment: 'left',
      locale: 'pt-BR',
      width: 358,
    });
  });

  it('no tema escuro usa o botão preto do Google e redesenha na troca', async () => {
    const fake = installFakeGoogle();
    setTheme('dark');
    const { unmount } = renderButton();
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL });
    const themes = () =>
      fake.renderButton.mock.calls.map(([, options]) => options.theme);
    expect(themes()).toEqual(['filled_black']);
    act(() => setTheme('light'));
    expect(themes()).toEqual(['filled_black', 'outline']);
    // na mesma largura e no mesmo tema, não redesenha
    act(() => setTheme('light'));
    expect(fake.renderButton).toHaveBeenCalledTimes(2);
    unmount();
    setTheme('dark');
    expect(fake.renderButton).toHaveBeenCalledTimes(2);
  });

  it('espaço estreito: o botão fica no mínimo do Google (200 px)', async () => {
    slotWidth = 180;
    const fake = installFakeGoogle();
    renderButton();
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL });
    expect(fake.renderButton.mock.calls[0][1].width).toBe(200);
  });

  it('aviso dos Termos com 2 links, depois o divisor', async () => {
    installFakeGoogle();
    const { container } = renderButton();
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL });

    const legal = container.querySelector('.auth-legal')!;
    expect(legal).toHaveTextContent(
      'Ao continuar com o Google, você aceita os Termos de uso e a Política de privacidade.',
    );
    // Duas linhas fixas: a troca para a fonte Inter não refaz a quebra do
    // texto (a 375 e 390 px a quebra mudava e custava até 0,041 de CLS).
    const lines = [...legal.querySelectorAll('.auth-legal__line')].map(
      (line) => line.textContent,
    );
    expect(lines).toEqual([
      'Ao continuar com o Google, você aceita os',
      'Termos de uso e a Política de privacidade.',
    ]);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Termos de uso' })).toHaveAttribute(
      'href',
      '/termos',
    );
    expect(
      screen.getByRole('link', { name: 'Política de privacidade' }),
    ).toHaveAttribute('href', '/privacidade');

    const divider = container.querySelector('.auth-divider')!;
    expect(divider).toHaveTextContent('ou entre com seu e-mail');
    // Ordem na tela = ordem no DOM: botão, aviso, divisor.
    const slot = container.querySelector('.google-signin__slot')!;
    expect(
      slot.compareDocumentPosition(legal) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      legal.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('o texto do divisor muda por tela', async () => {
    installFakeGoogle();
    renderButton({ divider: 'ou crie a conta com seu e-mail' });
    expect(
      await screen.findByText('ou crie a conta com seu e-mail'),
    ).toBeInTheDocument();
  });

  it('clicar no botão entrega a credencial a quem chamou', async () => {
    const fake = installFakeGoogle();
    fake.nextCredential = 'jwt-de-teste';
    const { onCredential } = renderButton();
    await userEvent.click(
      await screen.findByRole('button', { name: FAKE_BUTTON_LABEL }),
    );
    expect(onCredential).toHaveBeenCalledWith('jwt-de-teste');
  });

  it('depois de sair da tela, a credencial não vai para ninguém', async () => {
    const fake = installFakeGoogle();
    const { onCredential, unmount } = renderButton();
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL });
    unmount();
    fake.respond({ credential: 'tarde-demais' });
    expect(onCredential).not.toHaveBeenCalled();
  });

  it('o espaço do botão existe antes do script chegar (sem salto)', () => {
    const { container } = renderButton();
    expect(container.querySelector('.google-signin__slot')).toBeInTheDocument();
    expect(container.querySelector('.auth-legal')).toBeInTheDocument();
    expect(container.querySelector('.auth-divider')).toBeInTheDocument();
    expect(document.querySelectorAll(`script[src="${SRC}"]`)).toHaveLength(1);
  });

  it('montar de novo não injeta o script outra vez', () => {
    const first = renderButton();
    first.unmount();
    renderButton();
    expect(document.querySelectorAll(`script[src="${SRC}"]`)).toHaveLength(1);
  });

  it('script bloqueado: um aviso no mesmo espaço, o e-mail continua', async () => {
    renderButton();
    const script = document.querySelector(`script[src="${SRC}"]`)!;
    script.dispatchEvent(new Event('error'));
    expect(
      await screen.findByText(
        'O botão do Google não carregou. Entre com seu e-mail abaixo.',
      ),
    ).toBeInTheDocument();
  });

  it('sem violações de acessibilidade (axe)', async () => {
    installFakeGoogle();
    const { container } = renderButton();
    await screen.findByRole('button', { name: FAKE_BUTTON_LABEL });
    expect(await axe(container)).toHaveNoViolations();
  });
});
