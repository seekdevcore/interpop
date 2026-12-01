/**
 * Dublê do `window.google.accounts.id` (Google Identity Services) para os
 * testes da Fatia 3b. O `renderButton` desenha um <button> comum no lugar
 * do iframe do Google; clicar nele chama a função de retorno do
 * `initialize` com a credencial escolhida em `nextCredential`.
 */
import { vi } from 'vitest';
import type {
  GoogleAccountsId,
  GoogleCredentialResponse,
  GsiButtonConfiguration,
  GsiInitConfig,
} from '@/services/googleIdentity';

export const FAKE_BUTTON_LABEL = 'Continuar com o Google';

export function installFakeGoogle() {
  let callback: ((r: GoogleCredentialResponse) => void) | null = null;
  const fake = {
    nextCredential: 'credencial-do-google',
    initialize: vi.fn((config: GsiInitConfig) => {
      callback = config.callback;
    }),
    renderButton: vi.fn(
      (parent: HTMLElement, options: GsiButtonConfiguration) => {
        void options;
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = FAKE_BUTTON_LABEL;
        button.addEventListener('click', () =>
          callback?.({ credential: fake.nextCredential, select_by: 'btn' }),
        );
        parent.replaceChildren(button);
      },
    ),
    /** Simula o Google devolvendo uma credencial, sem clicar. */
    respond(response: GoogleCredentialResponse) {
      callback?.(response);
    },
  };
  const api: GoogleAccountsId = {
    initialize: fake.initialize,
    renderButton: fake.renderButton,
  };
  window.google = { accounts: { id: api } };
  return fake;
}

export function uninstallFakeGoogle() {
  delete window.google;
}
