/** O campo do corpo: barra, "Mais comandos", sugestões e guia (P5 e U24). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import articleService from '@/services/articleService';
import {
  article,
  BODY,
  button,
  field,
  openArticle,
  openEditor,
  resetEditor,
  typeBody,
} from './editor';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/articleService', () => ({
  default: {
    getCachedCategories: vi.fn(),
    get: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

const user = userEvent.setup();
const selected = () =>
  field(BODY).value.slice(field(BODY).selectionStart, field(BODY).selectionEnd);

beforeEach(resetEditor);

describe('Barra de formatação', () => {
  it('envolve o trecho escolhido e o deixa selecionado', async () => {
    openEditor();
    typeBody('Um texto aqui|');
    field(BODY).setSelectionRange(3, 8);
    await user.click(button('Negrito'));
    expect(field(BODY)).toHaveValue('Um \\textbf{texto} aqui');
    expect(field(BODY)).toHaveFocus();
    expect(selected()).toBe('texto');
  });

  it('insere pelo navegador, para o Ctrl+Z continuar funcionando', async () => {
    const insert = vi.fn((_: string, __: boolean, text: string) => {
      const area = field(BODY);
      const { selectionStart: from, selectionEnd: to, value } = area;
      fireEvent.change(area, {
        target: { value: value.slice(0, from) + text + value.slice(to) },
      });
      return true;
    });
    document.execCommand = insert as never;
    try {
      openEditor();
      typeBody('Oi |');
      await user.click(button('Itálico'));
      expect(insert).toHaveBeenCalledExactlyOnceWith(
        'insertText',
        false,
        '\\textit{termo estrangeiro}',
      );
      expect(field(BODY)).toHaveValue('Oi \\textit{termo estrangeiro}');
      expect(selected()).toBe('termo estrangeiro');
    } finally {
      delete (document as Partial<Document>).execCommand;
    }
  });

  it('tem os cinco comandos, cada um com nome', () => {
    openEditor();
    const bar = screen.getByRole('group', { name: 'Formatação do texto' });
    expect(
      within(bar)
        .getAllByRole('button')
        .map((item) => item.getAttribute('aria-label') ?? item.textContent),
    ).toEqual([
      'Negrito',
      'Itálico',
      'Subtítulo principal',
      'Sub-seção',
      'Citação',
      'Mais comandos',
    ]);
    // O nome do menu fica escrito no botão, e não só para o leitor de tela.
    expect(within(bar).getByText('Mais comandos')).toBeVisible();
  });
});

describe('Mais comandos', () => {
  const open = () => user.click(button('Mais comandos'));

  it('insere o comando e fecha', async () => {
    openEditor();
    await open();
    expect(button('Mais comandos')).toHaveAttribute('aria-expanded', 'true');
    await user.click(button(/^Link externo/));
    expect(field(BODY)).toHaveValue('\\href{https://site.com}{Clique aqui}');
    expect(field(BODY)).toHaveFocus();
    expect(button('Mais comandos')).toHaveAttribute('aria-expanded', 'false');
  });

  it('lista o guia e os comandos que não cabem na barra', async () => {
    openEditor();
    await open();
    const menu = screen.getByRole('group', { name: 'Mais comandos' });
    expect(
      within(menu)
        .getAllByRole('button')
        .map(
          (item) => (item.querySelector('strong') ?? item).textContent ?? '',
        ),
    ).toEqual([
      'Ver guia completo',
      'Citação com autoria',
      'Tag ou categoria',
      'Outra matéria',
      'Link externo',
      'Imagem com legenda',
      'Vídeo externo',
    ]);
    // Como no protótipo: cada grupo com o seu título.
    expect(
      within(within(menu).getByRole('group', { name: 'Links' }))
        .getAllByRole('button')
        .map((item) => item.querySelector('strong')?.textContent),
    ).toEqual(['Tag ou categoria', 'Outra matéria', 'Link externo']);
    expect(within(menu).getByRole('group', { name: 'Citação' })).toBeVisible();
    expect(within(menu).getByRole('group', { name: 'Mídias' })).toBeVisible();
  });

  it('fecha com Esc, com o foco de volta no botão, e com clique fora', async () => {
    openEditor();
    await open();
    await user.tab();
    await user.keyboard('{Escape}');
    expect(button('Mais comandos')).toHaveFocus();
    expect(screen.queryByRole('button', { name: /^Link externo/ })).toBeNull();

    await open();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('button', { name: /^Link externo/ })).toBeNull();
  });
});

describe('Sugestões', () => {
  const MINE = article({ id: '7', slug: 'um-artigo', title: 'Um artigo meu' });
  const found = (...results: object[]) =>
    vi.mocked(articleService.list).mockResolvedValue({
      data: { results, count: results.length },
    } as never);
  const person = (full_name: string, role = 'editor') => ({
    author: { id: full_name, full_name, role },
  });
  const options = () =>
    screen
      .getAllByRole('option')
      .filter((item) => item.closest('[role=listbox]'));

  beforeEach(() =>
    found(
      article({ id: '1', slug: 'round-6', title: 'Round 6', ...person('Lia') }),
      article({
        id: '2',
        slug: 'geopolitica-do-pop',
        title: 'Geopolítica do pop',
        ...person('João Médici'),
      }),
      MINE,
      article({ id: '3', slug: 'oculto', title: 'Oculto', status: 'draft' }),
    ),
  );

  it('\\artigo{ oferece as publicadas, menos a própria, e escolhe pelo teclado', async () => {
    await openArticle();
    typeBody('Veja \\artigo{|');
    const list = await screen.findByRole('listbox', {
      name: 'Matérias do site',
    });
    await waitFor(() => expect(options()).toHaveLength(2));
    expect(articleService.list).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'published' }),
    );
    expect(list).toHaveTextContent('Round 6');
    expect(list).toHaveTextContent('Música');
    expect(options()[0]).toHaveAttribute('aria-selected', 'true');
    expect(field(BODY)).toHaveAttribute(
      'aria-activedescendant',
      options()[0].id,
    );

    await user.keyboard('{ArrowDown}{Enter}');
    expect(field(BODY)).toHaveValue(
      'Veja \\artigo{geopolitica-do-pop}{Leia mais}',
    );
    expect(selected()).toBe('Leia mais');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('filtra sem acento enquanto a pessoa digita', async () => {
    openEditor();
    typeBody('\\artigo{geopoli|');
    await waitFor(() => expect(options()).toHaveLength(1));
    expect(options()[0]).toHaveTextContent('Geopolítica do pop');
    expect(screen.getByText('Filtrando por “geopoli”')).toBeInTheDocument();
  });

  it('quote[ oferece quem assina matéria publicada, e o clique escolhe', async () => {
    openEditor();
    typeBody('\\begin{quote}[med|]\nOi\n\\end{quote}');
    await screen.findByRole('listbox', { name: 'Autores disponíveis' });
    await waitFor(() => expect(options()).toHaveLength(1));
    await user.click(options()[0]);
    expect(field(BODY)).toHaveValue(
      '\\begin{quote}[João Médici]\nOi\n\\end{quote}',
    );
    expect(field(BODY)).toHaveFocus();
  });

  it('Esc fecha e volta a abrir ao digitar; sem opção, Enter é do texto', async () => {
    openEditor();
    typeBody('\\begin{quote}[Li|');
    await waitFor(() => expect(options()).toHaveLength(1));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();

    typeBody('\\begin{quote}[Lis|');
    expect(
      await screen.findByText(/Nenhuma opção corresponde à busca/),
    ).toBeVisible();
    expect(fireEvent.keyDown(field(BODY), { key: 'Enter' })).toBe(true);
  });

  it('não tem problema de acessibilidade com a lista aberta', async () => {
    const { container } = openEditor();
    typeBody('\\artigo{|');
    await waitFor(() => expect(options().length).toBeGreaterThan(0));
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('Guia de sintaxe', () => {
  const dialog = () =>
    screen.getByRole('dialog', { name: 'Guia de sintaxe editorial' });

  it('abre embaixo do campo, mostra cada comando e devolve o foco', async () => {
    openEditor();
    await user.click(button(/^Guia de sintaxe editorial/));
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
    ])
      expect(dialog()).toHaveTextContent(command);
    expect((await axe(dialog())).violations).toEqual([]);

    await user.click(within(dialog()).getByRole('button', { name: 'Entendi' }));
    expect(button(/^Guia de sintaxe editorial/)).toHaveFocus();
  });

  it('abre também pelo "Mais comandos"', async () => {
    openEditor();
    await user.click(button('Mais comandos'));
    await user.click(button('Ver guia completo'));
    expect(dialog()).toBeVisible();
    await user.keyboard('{Escape}');
    expect(button('Mais comandos')).toHaveFocus();
  });
});
