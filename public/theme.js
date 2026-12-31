/*
 * Tema claro ou escuro antes da primeira pintura (ADR-057, seção 6).
 * Roda no <head>, antes do CSS e do app, para a página não piscar branco.
 * Fica em arquivo próprio porque a CSP (script-src 'self') barra script
 * dentro do HTML. As regras são as mesmas de src/theme/theme.ts, que assume
 * depois; src/theme/__tests__/themeBoot.test.ts confere os dois juntos.
 */
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('interpop-theme');
  } catch {
    // armazenamento bloqueado: segue o aparelho
  }
  var theme =
    saved === 'light' || saved === 'dark'
      ? saved
      : window.matchMedia &&
          window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
  document.documentElement.classList.toggle('dark', theme === 'dark');
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = meta.getAttribute('data-' + theme);
})();
