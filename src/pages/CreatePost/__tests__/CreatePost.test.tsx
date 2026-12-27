/**
 * Ícones do editor de publicação.
 *
 * Regressão: "← Painel Admin", "✏️ Editar", "👁 Prévia", o 🖼️ da área de
 * upload e o ✕ de remover capa eram glifos no texto. A seta e os emojis
 * entravam no nome acessível dos botões. Agora são SVG do lucide-react com
 * aria-hidden.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import articleService from '@/services/articleService';
import type { PermissionCode } from '@/services/permissionService';
import { fakeAuth } from '@/test/auth';
import { CreatePost } from '../index';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/articleService', () => ({
  default: {
    getCachedCategories: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

const GLYPH = /\p{Extended_Pictographic}|[←↪✕]/u;

function expectDecorativeSvg(el: Element | null, what: string) {
  const svg = el?.querySelector('svg');
  expect(svg, `${what} sem ícone SVG`).not.toBeNull();
  expect(svg).toHaveAttribute('aria-hidden', 'true');
}

function renderPage(editingSlug?: string) {
  return render(
    <MemoryRouter>
      <CreatePost editingSlug={editingSlug} />
    </MemoryRouter>,
  );
}

function serveArticle(authorId: string) {
  vi.mocked(articleService.get).mockResolvedValue({
    data: {
      title: 'Título',
      excerpt: 'Resumo',
      body: 'Corpo',
      author: { id: authorId },
      category: { id: 1, name: 'Música', slug: 'musica' },
      cover_caption: 'Legenda',
      is_featured: false,
      cover_image: 'https://example.com/capa.jpg',
    },
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useAuth).mockReturnValue(
    fakeAuth({ user: { id: 'ana', full_name: 'Ana Souza', role: 'editor' } }),
  );
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([
    { id: 1, name: 'Música', slug: 'musica' },
  ] as never);
});

describe('CreatePost — ícones', () => {
  it('voltar ao painel tem nome "Painel Admin" e ícone SVG', async () => {
    renderPage();
    const back = await screen.findByRole('link', { name: 'Painel Admin' });
    expect(back.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(back, 'Painel Admin');
  });

  // Fatia 5: era um <button> que só chamava navigate('/admin').
  it('"Painel Admin" é o link de seta de voltar, apontando para /admin', async () => {
    renderPage();
    const back = await screen.findByRole('link', { name: 'Painel Admin' });
    expect(back).toHaveAttribute('href', '/admin');
    expect(back).toHaveClass('arrow-link', 'arrow-link--back');
    expect(back).not.toHaveClass('arrow-link--on-dark');
  });

  it('alternância Prévia/Editar sem emoji, com ícone nos dois estados', async () => {
    renderPage();
    const toPreview = await screen.findByRole('button', { name: 'Prévia' });
    expectDecorativeSvg(toPreview, 'Prévia');

    fireEvent.click(toPreview);
    const toEdit = screen.getByRole('button', { name: 'Editar' });
    expectDecorativeSvg(toEdit, 'Editar');
  });

  it('área de upload da capa usa ícone SVG, sem o emoji 🖼️', async () => {
    renderPage();
    const dropzone = await screen.findByRole('button', {
      name: /arraste uma imagem/,
    });
    expect(dropzone.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(dropzone, 'dropzone');
  });

  it('remover capa mantém o aria-label e troca o ✕ por ícone SVG', async () => {
    serveArticle('ana');
    renderPage('um-artigo');

    const remove = await screen.findByRole('button', {
      name: 'Remover imagem de capa',
    });
    expect(remove.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(remove, 'remover capa');
  });
});

/**
 * A rota só sabe que a pessoa edita alguma matéria. Se esta é dela ou de
 * outra, só se sabe depois de carregar (fatia 10d-2).
 */
describe('EditPost — permissão por autoria', () => {
  const enter = (...permissions: PermissionCode[]) =>
    vi.mocked(useAuth).mockReturnValue(
      fakeAuth({
        user: { id: 'ana', full_name: 'Ana Souza', role: 'editor' },
        permissions,
      }),
    );
  const refusal = 'Você não pode editar esta publicação.';

  it.each<[string, PermissionCode]>([
    ['ana', 'articles.manage_own'],
    ['outra', 'articles.edit_others'],
  ])('matéria de "%s" abre com %s', async (author, permission) => {
    enter(permission);
    serveArticle(author);
    renderPage('um-artigo');
    expect(await screen.findByDisplayValue('Título')).toBeInTheDocument();
    expect(screen.queryByText(refusal)).toBeNull();
  });

  it.each<[string, PermissionCode]>([
    ['ana', 'articles.edit_others'],
    ['outra', 'articles.manage_own'],
  ])('matéria de "%s" não abre só com %s', async (author, permission) => {
    enter(permission);
    serveArticle(author);
    renderPage('um-artigo');
    expect(await screen.findByText(refusal)).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Título')).toBeNull();
  });

  it('a volta leva ao Painel só quem entra nele', () => {
    enter('articles.create', 'panel.access');
    const { unmount } = renderPage();
    expect(screen.getByRole('link', { name: 'Painel Admin' })).toHaveAttribute(
      'href',
      '/admin',
    );
    unmount();

    enter('articles.create');
    renderPage();
    expect(screen.queryByRole('link', { name: 'Painel Admin' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute(
      'href',
      '/',
    );
  });
});
