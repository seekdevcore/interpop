/**
 * Ícones do editor de publicação.
 *
 * Regressão: "← Painel Admin", "✏️ Editar", "👁 Prévia", o 🖼️ da área de
 * upload e o ✕ de remover capa eram glifos no texto. A seta e os emojis
 * entravam no nome acessível dos botões. Agora são SVG do lucide-react com
 * aria-hidden.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import articleService from '@/services/articleService';
import type { PermissionCode } from '@/services/permissionService';
import { fakeAuth } from '@/test/auth';
import { CreatePost, EditPost } from '../index';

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
  // O jsdom não tem as duas.
  URL.createObjectURL = vi.fn(() => 'blob:capa');
  URL.revokeObjectURL = vi.fn();
  vi.mocked(useAuth).mockReturnValue(
    fakeAuth({ user: { id: 'ana', full_name: 'Ana Souza', role: 'editor' } }),
  );
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([
    { id: 1, name: 'Música', slug: 'musica' },
  ] as never);
});

describe('CreatePost — ícones', () => {
  it('voltar ao painel tem nome "Painel" e ícone SVG', async () => {
    renderPage();
    const back = await screen.findByRole('link', { name: 'Painel' });
    expect(back.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(back, 'Painel');
  });

  // Fatia 5: era um <button> que só chamava navigate('/admin').
  it('"Painel" é o link de seta de voltar, apontando para /admin', async () => {
    renderPage();
    const back = await screen.findByRole('link', { name: 'Painel' });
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
    expect(screen.getByRole('link', { name: 'Painel' })).toHaveAttribute(
      'href',
      '/admin',
    );
    unmount();

    enter('articles.create');
    renderPage();
    expect(screen.queryByRole('link', { name: 'Painel' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute(
      'href',
      '/',
    );
  });
});

/** Achados A e B da fatia 10d-2. */
describe('Depois de salvar', () => {
  const user = userEvent.setup();
  const button = (name: string) => screen.findByRole('button', { name });

  /** As duas rotas, como em AppRouter. */
  const renderRoutes = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/criar-publicacao" element={<CreatePost />} />
          <Route path="/editar-publicacao/:slug" element={<EditPost />} />
        </Routes>
      </MemoryRouter>,
    );

  async function fillForm(title: string) {
    const type = (label: string, text: string) =>
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: text },
      });
    await screen.findByRole('option', { name: 'Música' });
    type('Título da publicação *', title);
    type('Resumo *', 'Outro resumo');
    type('Corpo do artigo *', 'Outro corpo');
    type('Categoria *', '1');
    type('Legenda da capa *', 'Outra legenda');
    await user.upload(
      screen.getByLabelText('Selecionar imagem de capa do dispositivo'),
      new File(['x'], 'capa.png', { type: 'image/png' }),
    );
  }

  async function edit(status: 'draft' | 'published') {
    serveArticle('ana');
    vi.mocked(articleService.update).mockResolvedValue({
      data: { status },
    } as never);
    renderRoutes('/editar-publicacao/um-artigo');
    await screen.findByDisplayValue('Título');
    await user.click(await button('Salvar alterações'));
  }

  it('"Nova publicação" depois de editar cria outra matéria, sem mexer na editada', async () => {
    await edit('published');
    await user.click(await button('Nova publicação'));
    await fillForm('Matéria nova');
    vi.mocked(articleService.create).mockResolvedValue({ data: {} } as never);
    await user.click(
      await screen.findByRole('button', {
        name: /^(Publicar|Salvar alterações)$/,
      }),
    );

    await screen.findByRole('heading', { level: 1, name: /enviada|salvas/ });
    expect(articleService.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: 'Matéria nova', status: 'published' }),
    );
    expect(articleService.update).toHaveBeenCalledExactlyOnceWith(
      'um-artigo',
      expect.objectContaining({ title: 'Título' }),
    );
  });

  it('"Nova publicação" depois de criar volta com o formulário vazio', async () => {
    vi.mocked(articleService.create).mockResolvedValue({ data: {} } as never);
    renderRoutes('/criar-publicacao');
    await fillForm('Primeira');
    await user.click(await button('Publicar'));
    await screen.findByRole('heading', { name: 'Publicação enviada!' });
    expect(screen.getByRole('main')).toHaveTextContent(
      'já está disponível para os leitores',
    );

    await user.click(await button('Nova publicação'));
    expect(await screen.findByLabelText('Título da publicação *')).toHaveValue(
      '',
    );
    expect(await button('Publicar')).toBeDisabled();
  });

  it('editar uma matéria publicada diz que as alterações estão no ar', async () => {
    await edit('published');
    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'Alterações salvas!',
    });
    await waitFor(() => expect(title).toHaveFocus());
    const main = screen.getByRole('main');
    expect(main).toHaveTextContent('já aparece atualizada para os leitores');
    expect(main).not.toHaveTextContent('enviada');
    expect(await button('Ver no site')).toBeInTheDocument();
  });

  it('editar um rascunho não diz que ele está no ar', async () => {
    await edit('draft');
    await screen.findByRole('heading', {
      level: 1,
      name: 'Alterações salvas!',
    });
    const main = screen.getByRole('main');
    expect(main).toHaveTextContent('continua como rascunho');
    expect(main).not.toHaveTextContent(/disponível|atualizada|publicada/);
    expect(screen.queryByRole('button', { name: 'Ver no site' })).toBeNull();
  });
});

/** Fatia 12a (ADR-061): a sintaxe e as regras do servidor no editor atual. */
describe('Sintaxe, limites e erros do servidor', () => {
  const user = userEvent.setup();
  const type = (label: string, text: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
  const preview = () =>
    screen.getByRole('complementary', { name: 'Pré-visualização do artigo' });

  async function save(refusal: unknown) {
    serveArticle('ana');
    vi.mocked(articleService.update).mockRejectedValue(refusal);
    renderPage('um-artigo');
    await screen.findByDisplayValue('Título');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    return screen.findByRole('alert');
  }

  it('mostra todos os erros que o servidor mandou, um por linha', async () => {
    const alert = await save({
      response: {
        status: 400,
        data: {
          title: ['O título aceita até 120 caracteres.'],
          body: [
            'Linha 1: falta fechar a chave de \\textbf{',
            'Linha 3: o comando \\negrito não existe; veja o guia de sintaxe',
          ],
        },
      },
    });
    expect(
      within(alert)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'O título aceita até 120 caracteres.',
      'Linha 1: falta fechar a chave de \\textbf{',
      'Linha 3: o comando \\negrito não existe; veja o guia de sintaxe',
    ]);
  });

  it('leva o foco até os erros, que podem estar fora da tela', async () => {
    const alert = await save({
      response: { status: 400, data: { body: ['Linha 1: erro'] } },
    });
    expect(alert).toHaveFocus();
  });

  it('um erro só aparece sem lista', async () => {
    const alert = await save({ response: { status: 500 } });
    expect(alert).toHaveTextContent('HTTP 500');
    expect(within(alert).queryByRole('list')).toBeNull();
  });

  it('o corpo vai com as linhas de cima, para o número da linha bater', async () => {
    serveArticle('ana');
    vi.mocked(articleService.update).mockResolvedValue({
      data: { status: 'published' },
    } as never);
    renderPage('um-artigo');
    await screen.findByDisplayValue('Título');
    type('Corpo do artigo *', '\n\nTexto\n\n');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() =>
      expect(articleService.update).toHaveBeenCalledWith(
        'um-artigo',
        expect.objectContaining({ body: '\n\nTexto' }),
      ),
    );
  });

  it('título para em 120 caracteres e resumo em 240', () => {
    renderPage();
    expect(screen.getByLabelText('Título da publicação *')).toHaveAttribute(
      'maxlength',
      '120',
    );
    expect(screen.getByLabelText('Resumo *')).toHaveAttribute(
      'maxlength',
      '240',
    );
  });

  it('a prévia mostra a sintaxe, marca o erro e conta o tempo de leitura', async () => {
    renderPage();
    type(
      'Corpo do artigo *',
      `\\section{Título}\n\nUm \\negrito{erro} aqui. ${'palavra '.repeat(200)}`,
    );
    await user.click(screen.getByRole('button', { name: 'Prévia' }));
    expect(
      within(preview()).getByRole('heading', { level: 2, name: 'Título' }),
    ).toBeVisible();
    expect(preview().querySelector('mark')).toHaveTextContent(
      '\\negrito{erro}',
    );
    expect(preview()).toHaveTextContent('2 min de leitura');
  });

  it('a dica cita cada comando, e o campo aponta para ela', () => {
    renderPage();
    const body = screen.getByLabelText('Corpo do artigo *');
    const hint = screen
      .getByText('Sintaxe de formatação:')
      .closest('.create-post__hint')!;
    expect(hint).toContainElement(
      document.getElementById(body.getAttribute('aria-describedby')!),
    );
    for (const command of [
      '\\section{',
      '\\subsection{',
      '\\textbf{',
      '\\textit{',
      '\\begin{quote}[',
      '\\tag{',
      '\\artigo{',
      '\\href{',
      '\\begin{video}',
      '\\url{',
      '\\caption{',
    ]) {
      expect(hint).toHaveTextContent(command);
    }
    expect(hint).not.toHaveTextContent('##');
  });
});
