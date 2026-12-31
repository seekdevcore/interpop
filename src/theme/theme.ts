/**
 * Tema claro e escuro (F1, ADR-057 §6).
 *
 * Sem escolha, o site segue o tema do aparelho, também se ele mudar com a
 * página aberta. Depois do clique no botão, vale a escolha da pessoa, que
 * fica só no navegador (`localStorage`). Com o armazenamento bloqueado ou
 * cheio, a escolha vale enquanto a página estiver aberta.
 *
 * `public/theme.js` aplica as mesmas regras antes da primeira pintura. Ele
 * não passa pelo build, então a chave e as regras se repetem lá:
 * `themeBoot.test.ts` confere que os dois dão o mesmo resultado.
 */
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'interpop-theme';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const root = document.documentElement;
const subscribers = new Set<() => void>();
/** A escolha que não pôde ser guardada (`localStorage` bloqueado ou cheio). */
let choice: Theme | null = null;

function readChoice(): Theme | null {
  if (choice) return choice;
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

const deviceQuery = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function'
    ? window.matchMedia(DARK_QUERY)
    : null;

/** O tema que está na tela. */
export const getTheme = (): Theme =>
  root.classList.contains('dark') ? 'dark' : 'light';

function apply(theme: Theme) {
  // As duas cores da barra do navegador estão na própria <meta>.
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  const color = meta?.dataset[theme];
  if (meta && color) meta.content = color;

  if (theme === getTheme()) return;
  root.classList.toggle('dark', theme === 'dark');
  subscribers.forEach((notify) => notify());
}

const refresh = () =>
  apply(readChoice() ?? (deviceQuery()?.matches ? 'dark' : 'light'));

/** Troca o tema por escolha da pessoa e guarda a escolha. */
export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
    choice = null;
  } catch {
    choice = theme;
  }
  apply(theme);
}

/** Avisa a cada troca, já com o tema novo na página. Devolve o cancelamento. */
export function onThemeChange(notify: () => void): () => void {
  subscribers.add(notify);
  return () => void subscribers.delete(notify);
}

/** Liga o tema ao aparelho e às outras abas. Devolve a função que desliga. */
export function initTheme(): () => void {
  choice = null;
  refresh();
  const device = deviceQuery();
  // `key` vem nulo quando a outra aba limpa todos os dados do site
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === null) refresh();
  };
  device?.addEventListener('change', refresh);
  window.addEventListener('storage', onStorage);
  return () => {
    device?.removeEventListener('change', refresh);
    window.removeEventListener('storage', onStorage);
  };
}
