/**
 * Google Identity Services (GIS), o script do botão "Continuar com o
 * Google" (Fatia 3b, ADR-048).
 *
 * - Sem `VITE_GOOGLE_CLIENT_ID` ninguém chama este módulo: nem botão, nem
 *   script, nem pedido de rede ao Google.
 * - O script entra uma vez só, async, quando a tela Entrar ou Criar conta
 *   pede. Se a rede falhar, ele sai do documento e a próxima tela tenta de
 *   novo.
 * - O `initialize` do GIS roda uma vez por client ID. A função de retorno
 *   dele repassa a credencial a quem estiver na tela agora
 *   (`setCredentialHandler`), e a nenhuma tela que já saiu.
 */

export const GIS_SRC = 'https://accounts.google.com/gsi/client';

/** Resposta do botão: `credential` é o ID token (JWT) que o backend verifica. */
export interface GoogleCredentialResponse {
  credential?: unknown;
  select_by?: string;
}

export interface GsiInitConfig {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  auto_select?: boolean;
  ux_mode?: 'popup' | 'redirect';
}

/** Opções do `renderButton` que esta tela usa (subconjunto do GIS). */
export interface GsiButtonConfiguration {
  type: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  logo_alignment?: 'left' | 'center';
  locale?: string;
  width?: number;
}

export interface GoogleAccountsId {
  initialize: (config: GsiInitConfig) => void;
  renderButton: (parent: HTMLElement, options: GsiButtonConfiguration) => void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } };
  }
}

/** O client ID do Google, ou '' quando o recurso está desligado. */
export function googleClientId(): string {
  const value: unknown = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  return typeof value === 'string' ? value.trim() : '';
}

function currentApi(): GoogleAccountsId | null {
  return window.google?.accounts?.id ?? null;
}

let loading: Promise<GoogleAccountsId> | null = null;
let pendingScript: HTMLScriptElement | null = null;

/**
 * Carrega o GIS uma vez só. Chamadas ao mesmo tempo esperam a mesma
 * promessa; com o GIS já na página, resolve na hora sem tocar no documento.
 */
export function loadGoogleIdentity(): Promise<GoogleAccountsId> {
  const ready = currentApi();
  if (ready) return Promise.resolve(ready);
  // A promessa só vale enquanto o script dela estiver no documento.
  if (loading && pendingScript?.isConnected) return loading;

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${GIS_SRC}"]`,
  );
  const script = existing ?? document.createElement('script');
  if (!existing) {
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
  }
  pendingScript = script;

  const promise = new Promise<GoogleAccountsId>((resolve, reject) => {
    const fail = (reason: string) => {
      script.remove();
      if (loading === promise) {
        loading = null;
        pendingScript = null;
      }
      reject(new Error(reason));
    };
    script.addEventListener(
      'load',
      () => {
        const api = currentApi();
        if (api) resolve(api);
        else fail('O script do Google carregou sem google.accounts.id.');
      },
      { once: true },
    );
    script.addEventListener(
      'error',
      () => fail('O script do Google não carregou.'),
      { once: true },
    );
  });
  loading = promise;

  if (!existing) document.head.appendChild(script);
  return promise;
}

type CredentialHandler = (credential: string) => void;

let handler: CredentialHandler | null = null;
const initialized = new WeakMap<GoogleAccountsId, string>();

/** Roda o `initialize` do GIS uma vez por API e client ID. */
export function ensureInitialized(api: GoogleAccountsId, clientId: string) {
  if (initialized.get(api) === clientId) return;
  initialized.set(api, clientId);
  api.initialize({
    client_id: clientId,
    callback: (response) => {
      const credential = response?.credential;
      if (typeof credential === 'string' && credential) handler?.(credential);
    },
    // Nada de entrar sozinho: o leitor escolhe a conta no clique.
    auto_select: false,
    ux_mode: 'popup',
  });
}

/**
 * Quem recebe a próxima credencial. Devolve a função que desliga; ela só
 * desliga se ninguém tiver tomado o lugar desde então.
 */
export function setCredentialHandler(fn: CredentialHandler): () => void {
  handler = fn;
  return () => {
    if (handler === fn) handler = null;
  };
}

/** Largura do botão do Google: a do espaço, entre 200 e 400 px (limites do GIS). */
export function buttonWidth(slotWidth: number): number {
  if (!(slotWidth > 0)) return 0;
  return Math.min(400, Math.max(200, Math.floor(slotWidth)));
}
