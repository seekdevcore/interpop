/** Datas da matéria: a original fica, e ao lado vem o aviso da mudança (ADR-060). */
import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import articleService, { type ApiArticle } from '@/services/articleService';
import { useAuth } from '@/contexts/AuthContext';
import { fakeAuth } from '@/test/auth';
import { makeArticle } from '@/test/articles';
import { Article } from '../Article';

vi.mock('@/services/articleService', () => ({
  default: { get: vi.fn(), recordView: vi.fn(() => Promise.resolve()) },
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

const PUBLISHED = '2026-12-09T12:00:00Z';
const EARLIER = '2026-12-20T12:00:00Z';
const LATER = '2026-12-30T12:00:00Z';

beforeEach(() => {
  vi.mocked(useAuth).mockReturnValue(fakeAuth({ user: null, permissions: [] }));
});

async function renderArticle(dates: Partial<ApiArticle>) {
  const article = makeArticle(1, { published_at: PUBLISHED, ...dates });
  vi.mocked(articleService.get).mockResolvedValue({ data: article } as Awaited<
    ReturnType<typeof articleService.get>
  >);
  render(
    <MemoryRouter initialEntries={['/noticia/artigo-1']}>
      <Routes>
        <Route path="/noticia/:slug" element={<Article />} />
      </Routes>
    </MemoryRouter>,
  );
  // A data original aparece em todos os casos.
  const original = await screen.findByText('09 de dezembro de 2026');
  return [...original.parentElement!.children].map((item) => item.textContent);
}

it('matéria sem mudança mostra só a data original', async () => {
  const line = await renderArticle({ republished_at: null, edited_at: null });
  expect(line).toEqual(['09 de dezembro de 2026', '1 min de leitura']);
});

it('matéria editada mostra o aviso ao lado da data original', async () => {
  const line = await renderArticle({ edited_at: LATER });
  expect(line).toEqual([
    '09 de dezembro de 2026',
    'Editada',
    '1 min de leitura',
  ]);
});

it.each([
  ['republicada depois de editada', LATER, EARLIER, 'Publicada novamente'],
  ['editada depois de republicada', EARLIER, LATER, 'Editada'],
])(
  '%s: vale só o aviso mais recente',
  async (_, republished_at, edited_at, notice) => {
    const line = await renderArticle({ republished_at, edited_at });
    expect(line).toEqual([
      '09 de dezembro de 2026',
      notice,
      '1 min de leitura',
    ]);
  },
);
