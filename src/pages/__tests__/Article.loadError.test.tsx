/** Matéria que não abre: o aviso em português e o recuo lateral no celular. */
import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import articleService from '@/services/articleService';
import { useAuth } from '@/contexts/AuthContext';
import { fakeAuth } from '@/test/auth';
import { Article } from '../Article';

vi.mock('@/services/articleService', () => ({
  default: { get: vi.fn(), recordView: vi.fn() },
}));
vi.mock('@/services/commentService', () => ({
  default: { list: vi.fn(() => new Promise(() => {})) },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

it('o estilo da página não apaga o recuo lateral do container', async () => {
  vi.mocked(useAuth).mockReturnValue(fakeAuth({ user: null, permissions: [] }));
  vi.mocked(articleService.get).mockRejectedValue({
    response: { status: 500, data: null },
  });
  render(
    <MemoryRouter initialEntries={['/noticia/abc']}>
      <Routes>
        <Route path="/noticia/:slug" element={<Article />} />
      </Routes>
    </MemoryRouter>,
  );
  const title = await screen.findByRole('heading', {
    level: 1,
    name: 'Não foi possível abrir o artigo',
  });
  const box = title.closest<HTMLElement>('.container-sm');
  expect(box?.style.paddingLeft).toBe('');
  expect(box?.style.paddingRight).toBe('');
});
