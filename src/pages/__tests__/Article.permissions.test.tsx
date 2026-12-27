/**
 * O que a pessoa pode fazer na página da matéria (fatia 10d-2): editar,
 * excluir e comentar, cada um pela permissão que o endpoint exige.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import articleService from '@/services/articleService';
import commentService from '@/services/commentService';
import type { PermissionCode } from '@/services/permissionService';
import type { ApiUser } from '@/services/authService';
import { useAuth } from '@/contexts/AuthContext';
import { fakeAuth } from '@/test/auth';
import { makeArticle } from '@/test/articles';
import { Article } from '../Article';

vi.mock('@/services/articleService', () => ({
  default: { get: vi.fn(), recordView: vi.fn() },
}));
vi.mock('@/services/commentService', () => ({ default: { list: vi.fn() } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/components/layout/PageLayout', () => ({
  PageLayout: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

const ARTICLE = makeArticle(1);

async function open(
  permissions: PermissionCode[],
  user: Partial<ApiUser> | null = { id: 'eu', role: 'editor' },
) {
  vi.mocked(useAuth).mockReturnValue(fakeAuth({ user, permissions }));
  render(
    <MemoryRouter initialEntries={[`/noticia/${ARTICLE.slug}`]}>
      <Routes>
        <Route path="/noticia/:slug" element={<Article />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: ARTICLE.title });
}

const edit = () => screen.queryByRole('link', { name: 'Editar' });
const remove = () => screen.queryByRole('button', { name: 'Excluir' });
const box = () =>
  screen.queryByRole('textbox', { name: 'Escrever comentário' });

beforeEach(() => {
  vi.mocked(articleService.get).mockResolvedValue({ data: ARTICLE } as never);
  vi.mocked(articleService.recordView).mockResolvedValue({} as never);
  vi.mocked(commentService.list).mockResolvedValue({
    data: { results: [], count: 0, next: null },
  } as never);
});

describe('matéria de outra pessoa', () => {
  it('só com "Editar publicações de outras pessoas": Editar, sem Excluir', async () => {
    await open(['articles.edit_others']);
    expect(edit()).toBeInTheDocument();
    expect(remove()).toBeNull();
  });

  it('só com "Excluir publicações de outras pessoas": Excluir, sem Editar', async () => {
    await open(['articles.delete_others']);
    expect(remove()).toBeInTheDocument();
    expect(edit()).toBeNull();
  });

  it('com a permissão das próprias, nenhum botão', async () => {
    await open(['articles.manage_own']);
    expect(
      screen.queryByRole('group', { name: 'Ações da publicação' }),
    ).toBeNull();
  });
});

describe('a própria matéria', () => {
  const author = { id: ARTICLE.author.id, role: 'editor' } as const;

  it('pede "Editar e excluir as próprias publicações"', async () => {
    await open(['articles.manage_own'], author);
    expect(edit()).toBeInTheDocument();
    expect(remove()).toBeInTheDocument();
  });

  it('sem ela, nenhum botão, mesmo podendo mexer na dos outros', async () => {
    await open(['articles.edit_others', 'articles.delete_others'], author);
    expect(edit()).toBeNull();
    expect(remove()).toBeNull();
  });
});

describe('caixa de comentar', () => {
  it('aparece com "Comentar e curtir"', async () => {
    await open(['comments.create']);
    expect(box()).toBeInTheDocument();
  });

  it('sem a permissão, diz que o cargo não comenta', async () => {
    await open([]);
    expect(box()).toBeNull();
    expect(
      screen.getByText('Seu cargo não pode comentar nem curtir agora.'),
    ).toBeInTheDocument();
  });

  it('conta suspensa: diz que está suspensa', async () => {
    await open([], { id: 'eu', role: 'user', is_banned: true });
    expect(box()).toBeNull();
    expect(
      screen.getByText(
        'Sua conta está suspensa e não pode comentar nem curtir.',
      ),
    ).toBeInTheDocument();
  });

  it('sem sessão, convida a entrar', async () => {
    await open([], null);
    expect(box()).toBeNull();
    expect(screen.getByRole('link', { name: 'Entre' })).toBeInTheDocument();
  });
});
