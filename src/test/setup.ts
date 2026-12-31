/**
 * Setup global do Vitest — roda antes de cada arquivo de teste.
 *
 * - Carrega matchers do jest-dom (`toBeInTheDocument`, `toHaveAttribute`, etc.).
 * - Limpa o DOM e timers entre testes (evita vazamento de state).
 */
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});

// O jsdom não implementa a rolagem; `moveFocus` rola até quem recebe o foco.
// Os testes do modo demonstração rodam no ambiente `node`, sem `Element`.
if (typeof Element !== 'undefined') {
  Element.prototype.scrollIntoView ??= () => {};
}
