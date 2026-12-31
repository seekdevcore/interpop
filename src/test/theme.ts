/**
 * Dublês do tema (F1, ADR-057): o aparelho, com troca ao vivo, e o
 * `localStorage` bloqueado. O jsdom não tem `matchMedia`.
 */
import { vi } from 'vitest';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Aparelho claro ou escuro; `change` troca com a página aberta. */
export function stubDevice(dark: boolean) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  let isDark = dark;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === DARK_QUERY && isDark;
    },
    media: query,
    addEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => {
      if (query === DARK_QUERY) listeners.add(cb);
    },
    removeEventListener: (_: string, cb: (e: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    },
  }));
  return {
    listeners,
    change(next: boolean) {
      isDark = next;
      listeners.forEach((cb) => cb({ matches: next } as MediaQueryListEvent));
    },
  };
}

/** `localStorage` que falha ao ser lido, como com os dados do site bloqueados. */
export function blockStorage() {
  return vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('bloqueado', 'SecurityError');
  });
}

/** Tira a classe, a escolha guardada e os dublês. */
export function resetTheme() {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.classList.remove('dark');
  document.querySelector('meta[name="theme-color"]')?.remove();
  localStorage.clear();
}

/** A mesma `<meta>` do index.html, com as duas cores. */
export function addThemeColorMeta() {
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = 'cor-clara';
  meta.dataset.light = 'cor-clara';
  meta.dataset.dark = 'cor-escura';
  document.head.appendChild(meta);
  return meta;
}
