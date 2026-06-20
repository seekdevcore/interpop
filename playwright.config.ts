import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E (TX-17 / T30.1.X21). Specs em `e2e/`.
 *
 * O dev server (Vite) usa MSW (DEV-only) para a busca, então o smoke é
 * self-contained — não precisa do backend Django de pé. `reuseExistingServer`
 * aproveita um `npm run dev` já rodando localmente; em CI sobe um próprio.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
