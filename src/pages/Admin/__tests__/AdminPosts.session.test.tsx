/**
 * Publicações com o token de acesso vencido (30 min).
 *
 * Para a lista, que é pública, token vencido é visitante: a resposta é 200, só
 * com as publicadas, e nada renova a sessão. Aqui o serviço é o de verdade, e
 * quem finge é o servidor.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import api from '@/services/api';
import { makeArticle } from '@/test/articles';
import { mockAuth, renderAdmin } from './helpers';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/moderationService', () => ({
  default: { listBanRequests: vi.fn(() => new Promise(() => {})) },
}));

const DRAFT = makeArticle(1, { status: 'draft', title: 'Rascunho da Ana' });
const LIVE = makeArticle(2, { title: 'No ar' });

let tokenValid: boolean;
let calls: string[];

function answer(config: InternalAxiosRequestConfig, status: number, data = {}) {
  const response = { config, status, data, statusText: '', headers: {} };
  if (status < 400) return Promise.resolve(response);
  return Promise.reject(
    new AxiosError(String(status), undefined, config, null, response),
  );
}

const realAdapter = api.defaults.adapter;

beforeEach(() => {
  mockAuth('admin');
  tokenValid = false;
  calls = [];
  api.defaults.adapter = (config) => {
    const path = config.url!.replace('/api/v1', '');
    calls.push(path);
    if (path === '/auth/refresh/') {
      tokenValid = true;
      return answer(config, 200);
    }
    if (path === '/categories/') return answer(config, 200, { results: [] });
    if (path === '/article-summary/')
      return tokenValid
        ? answer(config, 200, { total: 2, draft: 1, published: 1 })
        : answer(config, 401);
    if (path === '/articles/') {
      const results = tokenValid ? [DRAFT, LIVE] : [LIVE];
      return answer(config, 200, { count: results.length, results });
    }
    return answer(config, 404);
  };
});

afterEach(() => {
  api.defaults.adapter = realAdapter;
});

describe('token vencido', () => {
  it('ao abrir, renova a sessão e mostra os rascunhos', async () => {
    renderAdmin('/admin/publicacoes');
    expect(await screen.findByText('No ar')).toBeInTheDocument();
    expect(screen.getByText('Rascunho da Ana')).toBeInTheDocument();
    expect(calls.filter((path) => path === '/auth/refresh/')).toHaveLength(1);
  });

  it('também ao filtrar, com a tela já aberta', async () => {
    const user = userEvent.setup();
    tokenValid = true;
    renderAdmin('/admin/publicacoes');
    await screen.findByText('Rascunho da Ana');

    tokenValid = false;
    await user.click(
      within(
        screen.getByRole('group', { name: 'Filtrar por status' }),
      ).getByRole('button', { name: 'Rascunhos' }),
    );
    expect(await screen.findByText('Rascunho da Ana')).toBeInTheDocument();
    expect(calls).toContain('/auth/refresh/');
  });
});
