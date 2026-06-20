import { test, expect } from '@playwright/test';

/**
 * Smoke E2E da página /buscar (F-30) + regressão do fix de 401 anônimo.
 *
 * O fix (cookie-dica `has_session`): visitante anônimo NÃO deve sondar
 * /auth/me/ nem disparar /auth/refresh/ — eram 2 requests natimortos (2× 401)
 * em toda carga pública. Este teste é a prova end-to-end em browser real.
 */
test.describe('Busca — smoke + ausência de 401 anônimo', () => {
  test('carrega /buscar sem 401 e sem probe de auth para anônimo', async ({ page }) => {
    const authProbes: string[] = [];
    const unauthorized: string[] = [];
    page.on('request', (r) => {
      const u = r.url();
      if (u.includes('/api/v1/auth/me/') || u.includes('/api/v1/auth/refresh/')) {
        authProbes.push(`${r.method()} ${u}`);
      }
    });
    page.on('response', (r) => {
      if (r.status() === 401) unauthorized.push(r.url());
    });

    await page.goto('/buscar', { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle(/Interpop/);

    expect(authProbes, `auth probes inesperados p/ anônimo: ${authProbes.join(', ')}`).toHaveLength(0);
    expect(unauthorized, `respostas 401 inesperadas: ${unauthorized.join(', ')}`).toHaveLength(0);
  });

  test('busca por texto renderiza resultados (MSW dev)', async ({ page }) => {
    await page.goto('/buscar', { waitUntil: 'networkidle' });
    const input = page.locator('input[type="search"]').first();
    await input.fill('kpop');
    await expect(page.getByText(/resultados?/i).first()).toBeVisible({ timeout: 8000 });
  });
});
