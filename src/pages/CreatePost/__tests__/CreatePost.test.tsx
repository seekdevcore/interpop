/** O editor de publicação: as seções, a prévia, as gravações e os erros (P4). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import articleService from '@/services/articleService';
import type { PermissionCode } from '@/services/permissionService';
import { initialPermissions } from '@/test/auth';
import { readDraftCopy } from '@/utils/draftCopy';
import type { ArticleForm } from '../form';
import {
  acceptSaves,
  BODY,
  button,
  enter,
  field,
  fillForm,
  narrowScreen,
  openArticle,
  openEditor,
  pickCover,
  refusal,
  resetEditor,
  serveArticle,
  TITLE,
  type,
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
const EDITOR = initialPermissions('editor');
const { create, update } = vi.mocked(articleService);
const GLYPH = /\p{Extended_Pictographic}|[←↪✕]/u;

function expectDecorativeSvg(el: Element | null, what: string) {
  const svg = el?.querySelector('svg');
  expect(svg, `${what} sem ícone SVG`).not.toBeNull();
  expect(svg).toHaveAttribute('aria-hidden', 'true');
}

const preview = () =>
  screen.getByRole('complementary', { name: 'Pré-visualização do artigo' });
const errorItems = () =>
  within(screen.getByRole('region', { name: /^Corrija/ }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

beforeEach(resetEditor);

describe('A tela', () => {
  it('tem as seções 01 Conteúdo e 02 Metadados', async () => {
    openEditor();
    const content = screen.getByRole('region', { name: 'Conteúdo' });
    const metadata = screen.getByRole('region', { name: 'Metadados' });
    expect(content).toHaveTextContent('01');
    expect(metadata).toHaveTextContent('02');
    expect(content).toContainElement(field(TITLE));
    expect(content).toContainElement(field(BODY));
    expect(metadata).toContainElement(field('Categoria *'));
    expect(metadata).toContainElement(field('Legenda e crédito da capa *'));
  });

  it.each([
    [TITLE, 120],
    ['Resumo *', 240],
  ])('%s para em %i caracteres e conta quantos já foram', (label, max) => {
    openEditor();
    expect(field(label)).toHaveAttribute('maxlength', String(max));
    expect(screen.getByText(`0/${max}`)).toBeVisible();

    type(label, 'BTS 🎤');
    expect(screen.getByText(`6/${max}`)).toBeVisible();
    expect(field(label)).toHaveAccessibleDescription(`6 de ${max} caracteres`);
  });

  it('o corpo mostra quantos caracteres tem, sem limite', () => {
    openEditor();
    expect(screen.getByText('0 caracteres')).toBeVisible();
    type(BODY, 'a');
    expect(screen.getByText('1 caractere')).toBeVisible();
  });

  it('a caixa de destaque diz em uma linha o que faz', () => {
    enter('ana', [...EDITOR, 'articles.review']);
    openEditor();
    expect(
      screen.getByRole('checkbox', { name: 'Destacar na home' }),
    ).toHaveAccessibleDescription('Vira a matéria principal.');
  });

  it('a caixa de destaque só aparece para quem pode marcar', () => {
    openEditor();
    expect(field('Categoria *')).toBeVisible();
    expect(screen.queryByText('Destacar na home')).toBeNull();
  });

  it('a capa e a legenda ficam juntas, no quadro da capa', () => {
    openEditor();
    const cover = screen.getByRole('group', { name: 'Capa da publicação *' });
    expect(cover).toContainElement(button(/arraste uma imagem/));
    expect(cover).toContainElement(field('Legenda e crédito da capa *'));
  });

  it('a volta é o link de seta, ao Painel só para quem entra nele', () => {
    const { unmount } = openEditor();
    const back = screen.getByRole('link', { name: 'Painel' });
    expect(back).toHaveAttribute('href', '/admin');
    expect(back).toHaveClass('arrow-link', 'arrow-link--back');
    expect(back.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(back, 'Painel');
    unmount();

    enter('ana', ['articles.create']);
    openEditor();
    expect(screen.queryByRole('link', { name: 'Painel' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('a capa é uma parada só do Tab: o seletor de arquivo não aparece na tela', async () => {
    openEditor();
    button(/arraste uma imagem/).focus();

    await user.tab();

    expect(field('Legenda e crédito da capa *')).toHaveFocus();
  });

  it('a capa usa ícones SVG, com nome nos dois estados', async () => {
    openEditor();
    const dropzone = button(/arraste uma imagem/);
    expect(dropzone.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(dropzone, 'dropzone');

    pickCover();
    const remove = button('Remover imagem de capa');
    expect(remove.textContent).not.toMatch(GLYPH);
    expectDecorativeSvg(remove, 'remover capa');
  });

  it('não tem problema de acessibilidade, com e sem erro', async () => {
    const { container } = openEditor();
    await screen.findByRole('option', { name: 'Música' });
    expect((await axe(container)).violations).toEqual([]);

    type(BODY, 'Um \\negrito{erro}');
    await user.click(button('Publicar'));
    expect((await axe(container)).violations).toEqual([]);
  });
});

describe('Prévia', () => {
  it('em tela larga fica ao lado, sem botão, e acompanha o texto', async () => {
    openEditor();
    expect(screen.queryByRole('button', { name: 'Prévia' })).toBeNull();
    expect(preview()).toHaveTextContent('Título do artigo');
    // Ela rola por dentro: precisa receber o foco para rolar pelo teclado.
    expect(preview()).toHaveAttribute('tabindex', '0');

    type(TITLE, 'A onda coreana');
    type(
      BODY,
      `\\section{Início}\n\nUm \\negrito{erro} aqui. ${'palavra '.repeat(200)}`,
    );
    await waitFor(() => expect(preview()).toHaveTextContent('A onda coreana'));
    expect(
      within(preview()).getByRole('heading', { level: 2, name: 'Início' }),
    ).toBeVisible();
    expect(preview().querySelector('mark')).toHaveTextContent(
      '\\negrito{erro}',
    );
    expect(preview()).toHaveTextContent('2 min de leitura');
  });

  it('a capa vem no alto, com a legenda, e a assinatura é de quem escreveu', async () => {
    await openArticle({
      author: { id: 'ana', full_name: 'Bia Souza' },
      published_at: '2026-06-08T12:00:00Z',
    });
    const cover = within(preview()).getByRole('figure');
    expect(cover).toHaveTextContent('Legenda');
    expect(
      cover.compareDocumentPosition(
        within(preview()).getByRole('heading', { name: 'Título' }),
      ),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(preview()).toHaveTextContent('Bia Souza');
    expect(preview()).toHaveTextContent('08 de junho de 2026');
  });

  it('em tela estreita o botão Prévia/Editar troca o formulário por ela', async () => {
    narrowScreen(true);
    openEditor();
    type(TITLE, 'A onda coreana');
    expect(screen.queryByRole('complementary')).toBeNull();
    expectDecorativeSvg(button('Prévia'), 'Prévia');

    await user.click(button('Prévia'));
    expect(preview()).toHaveTextContent('A onda coreana');
    expect(field(TITLE)).not.toBeVisible();

    expectDecorativeSvg(button('Editar'), 'Editar');
    await user.click(button('Editar'));
    expect(field(TITLE)).toBeVisible();
    expect(field(TITLE)).toHaveValue('A onda coreana');
  });
});

/**
 * A rota só sabe que a pessoa edita alguma matéria. Se esta é dela ou de
 * outra, só se sabe depois de carregar (fatia 10d-2).
 */
describe('Permissão por autoria', () => {
  const refused = 'Você não pode editar esta publicação.';

  it.each<[string, PermissionCode]>([
    ['ana', 'articles.manage_own'],
    ['outra', 'articles.edit_others'],
  ])('matéria de "%s" abre com %s', async (author, permission) => {
    enter('ana', [permission]);
    await openArticle({ author: { id: author } });
    expect(screen.queryByText(refused)).toBeNull();
  });

  it.each<[string, PermissionCode]>([
    ['ana', 'articles.edit_others'],
    ['outra', 'articles.manage_own'],
  ])('matéria de "%s" não abre só com %s', async (author, permission) => {
    enter('ana', [permission]);
    serveArticle({ author: { id: author } });
    openEditor('/editar-publicacao/um-artigo');
    expect(await screen.findByText(refused)).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Título')).toBeNull();
  });

  it('matéria que não carrega mostra o erro, sem formulário em branco para salvar', async () => {
    vi.mocked(articleService.get).mockRejectedValue(new Error('caiu'));
    openEditor('/editar-publicacao/um-artigo');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar a publicação para edição.',
    );
    expect(screen.queryByLabelText(TITLE)).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Salvar|Publicar/ }),
    ).toBeNull();
  });
});

describe('Salvar rascunho', () => {
  beforeEach(() => acceptSaves());

  it('salva só com o título, continua no editor e troca o endereço', async () => {
    const { router } = openEditor();
    type(TITLE, '  Provisório ');
    const title = field(TITLE);
    await user.click(button('Salvar rascunho'));

    expect(await screen.findByText('Rascunho salvo')).toBeInTheDocument();
    expect(create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: 'Provisório',
        status: 'draft',
        category_id: null,
      }),
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/editar-publicacao/materia-nova',
      ),
    );
    // A mesma tela: nada foi carregado de novo nem montado do zero.
    expect(articleService.get).not.toHaveBeenCalled();
    expect(field(TITLE)).toBe(title);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Editar publicação' }),
    ).toBeInTheDocument();

    type('Resumo *', 'Agora com resumo');
    await user.click(button('Salvar rascunho'));
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    const [slug, sent] = update.mock.calls[0];
    expect(slug).toBe('materia-nova');
    expect(sent).toMatchObject({ excerpt: 'Agora com resumo' });
    // A situação fica como está no servidor, e a capa que não mudou não vai.
    expect(sent.status).toBeUndefined();
    expect(sent.cover_image).toBeUndefined();
  });

  it('sem título não salva: diz o motivo e leva o foco até ele', async () => {
    openEditor();
    type('Resumo *', 'Só o resumo');
    await user.click(button('Salvar rascunho'));
    expect(create).not.toHaveBeenCalled();
    expect(field(TITLE)).toHaveFocus();
    expect(field(TITLE)).toBeInvalid();
    expect(field(TITLE)).toHaveAccessibleDescription(
      /O título é obrigatório\./,
    );

    type(TITLE, 'Agora tem');
    expect(field(TITLE)).toBeValid();
  });

  it('salva mesmo com erro no corpo', async () => {
    openEditor();
    type(TITLE, 'Com erro');
    type(BODY, '\\textbf{sem fechar');
    await user.click(button('Salvar rascunho'));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ body: '\\textbf{sem fechar' }),
      ),
    );
  });

  it('o que a pessoa escreve durante a gravação não se perde', async () => {
    let answer!: (value: never) => void;
    create.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    openEditor();
    type(TITLE, 'Primeiro');
    await user.click(button('Salvar rascunho'));
    type(TITLE, 'Primeiro e mais');
    // Segundo clique enquanto o primeiro não voltou: não cria outra matéria.
    await user.click(button(/Salvar rascunho|Salvando/));
    await act(async () =>
      answer({
        data: { id: '9', slug: 'primeiro', status: 'draft', title: 'Primeiro' },
      } as never),
    );
    expect(create).toHaveBeenCalledOnce();
    expect(field(TITLE)).toHaveValue('Primeiro e mais');
  });

  it('tirar a capa de um rascunho salvo vale no servidor', async () => {
    await openArticle({ status: 'draft' });
    await user.click(button('Remover imagem de capa'));
    await user.click(button('Salvar rascunho'));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        'um-artigo',
        expect.objectContaining({ cover_image: null }),
      ),
    );
  });

  it('não aparece em matéria no ar, nem para quem não abriria o rascunho depois', async () => {
    const { unmount } = await openArticle();
    expect(
      screen.queryByRole('button', { name: 'Salvar rascunho' }),
    ).toBeNull();
    expect(button('Salvar alterações')).toBeInTheDocument();
    unmount();

    enter('ana', ['articles.create']);
    openEditor();
    expect(
      screen.queryByRole('button', { name: 'Salvar rascunho' }),
    ).toBeNull();
    expect(button('Publicar')).toBeInTheDocument();
  });
});

describe('Publicar', () => {
  beforeEach(() => acceptSaves());

  it('publicar um rascunho manda a situação, e o endereço novo vale', async () => {
    acceptSaves({ slug: 'titulo-final' });
    const { router } = await openArticle({ status: 'draft' });
    await user.click(button('Publicar'));

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Publicação enviada!',
    });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(update).toHaveBeenCalledExactlyOnceWith(
      'um-artigo',
      expect.objectContaining({ status: 'published' }),
    );
    expect(router.state.location.pathname).toBe(
      '/editar-publicacao/titulo-final',
    );
  });

  it('matéria nova vai publicada, e "Nova publicação" volta com o formulário vazio', async () => {
    openEditor();
    await fillForm('Primeira');
    await user.click(button('Publicar'));
    await screen.findByRole('heading', { name: 'Publicação enviada!' });
    expect(create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: 'Primeira',
        status: 'published',
        category_id: 1,
        cover_image: expect.any(File),
      }),
    );
    expect(screen.getByRole('main')).toHaveTextContent(
      'já está disponível para os leitores',
    );

    await user.click(button('Nova publicação'));
    expect(field(TITLE)).toHaveValue('');
  });

  it('"Nova publicação" depois de editar cria outra matéria, sem mexer na editada', async () => {
    await openArticle();
    await user.click(button('Salvar alterações'));
    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'Alterações salvas!',
    });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.getByRole('main')).toHaveTextContent(
      'já aparece atualizada para os leitores',
    );
    expect(button('Ver no site')).toBeInTheDocument();
    expect(update.mock.calls[0][1].status).toBeUndefined();

    await user.click(button('Nova publicação'));
    await fillForm('Matéria nova');
    await user.click(button('Publicar'));
    await screen.findByRole('heading', { name: 'Publicação enviada!' });
    expect(create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: 'Matéria nova' }),
    );
    expect(update).toHaveBeenCalledOnce();
  });

  it('o corpo vai com as linhas de cima, para o número da linha bater', async () => {
    await openArticle();
    type(BODY, '\n\nTexto\n\n');
    await user.click(button('Salvar alterações'));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        'um-artigo',
        expect.objectContaining({ body: '\n\nTexto' }),
      ),
    );
  });

  it('com campo faltando explica cada um e leva o foco ao primeiro', async () => {
    openEditor();
    type(TITLE, 'Só o título');
    // Parece desligado, mas recebe o foco e o clique, e diz o motivo.
    expect(button('Publicar')).toHaveAttribute('aria-disabled', 'true');
    expect(button('Publicar')).toBeEnabled();
    await user.click(button('Publicar'));

    expect(create).not.toHaveBeenCalled();
    expect(field('Resumo *')).toHaveFocus();
    for (const message of [
      'O resumo é obrigatório.',
      'O corpo é obrigatório.',
      'A categoria é obrigatória.',
      'A imagem de capa é obrigatória.',
      'A legenda da capa é obrigatória (ex.: "Foto: Agência").',
    ])
      expect(screen.getByText(message)).toBeVisible();

    await fillForm();
    expect(screen.queryByText(/obrigatóri[oa]/)).toBeNull();
    expect(button('Publicar')).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('O que vai na gravação', () => {
  beforeEach(() => acceptSaves({ status: 'draft' }));

  it('a versão aberta vai junto, e a da resposta vale na gravação seguinte', async () => {
    await openArticle({ status: 'draft', version: 4 });
    type(TITLE, 'Primeira mudança');
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');
    type(TITLE, 'Segunda mudança');
    await user.click(button('Salvar rascunho'));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update.mock.calls.map(([, sent]) => sent.version)).toEqual([4, 5]);
  });

  it('matéria nova vai sem versão; depois de criada, com a da resposta', async () => {
    openEditor();
    type(TITLE, 'Ideia');
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');
    expect(create.mock.calls[0][0].version).toBeUndefined();
    type(TITLE, 'Ideia melhor');
    await user.click(button('Salvar rascunho'));
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    expect(update.mock.calls[0][1].version).toBe(1);
  });

  it('o destaque só vai quando a pessoa mexe nele: a tela pode estar velha', async () => {
    enter('ana', [...EDITOR, 'articles.review']);
    await openArticle({ status: 'draft', is_featured: true });
    type(TITLE, 'Outro título');
    await user.click(button('Salvar rascunho'));
    await screen.findByText('Rascunho salvo');
    await user.click(
      screen.getByRole('checkbox', { name: 'Destacar na home' }),
    );
    await user.click(button('Salvar rascunho'));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update.mock.calls.map(([, sent]) => sent.is_featured)).toEqual([
      undefined,
      false,
    ]);
  });
});

describe('Erros do corpo', () => {
  beforeEach(() => acceptSaves());
  const WRONG = 'Oi 🎤🎬\n\n\\negrito{a}\n\nFim \\textbf{sem fechar';

  it('a lista fica embaixo do campo, com a linha de cada um', async () => {
    openEditor();
    type(BODY, WRONG);
    expect(
      await screen.findByRole('region', {
        name: 'Corrija 2 erros para publicar',
      }),
    ).toHaveTextContent('Enquanto isso, dá para salvar o rascunho.');
    expect(errorItems()).toEqual([
      expect.stringMatching(/^Linha 3: .*\\negrito/),
      expect.stringMatching(/^Linha 5: .*\\textbf/),
    ]);
    expect(field(BODY)).toBeInvalid();
    expect(button('Publicar')).toHaveAccessibleDescription(
      'Corrija 2 erros para publicar',
    );
    expect(button('Salvar rascunho')).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );

    type(BODY, 'Oi \\negrito{a}');
    expect(
      await screen.findByRole('region', {
        name: 'Corrija 1 erro para publicar',
      }),
    ).toBeInTheDocument();
    type(BODY, 'Oi');
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: /^Corrija/ })).toBeNull(),
    );
  });

  it('clicar num erro leva o cursor à linha dele, com emoji antes', async () => {
    openEditor();
    type(BODY, WRONG);
    await screen.findByRole('region', { name: /^Corrija/ });
    await user.click(button(/^Linha 5/));
    expect(field(BODY)).toHaveFocus();
    expect(field(BODY).selectionStart).toBe(WRONG.indexOf('\\textbf'));
    await user.click(button(/^Linha 3/));
    expect(field(BODY).selectionStart).toBe(WRONG.indexOf('\\negrito'));
  });

  it('com erro não publica, e o foco vai ao primeiro erro', async () => {
    openEditor();
    await fillForm();
    type(BODY, WRONG);
    await user.click(button('Publicar'));
    expect(create).not.toHaveBeenCalled();
    expect(field(BODY)).toHaveFocus();
    expect(field(BODY).selectionStart).toBe(WRONG.indexOf('\\negrito'));
  });

  it('em tela estreita, com a prévia aberta, volta ao formulário', async () => {
    narrowScreen(true);
    openEditor();
    await fillForm();
    type(BODY, WRONG);
    await user.click(button('Prévia'));
    await user.click(button('Publicar'));
    expect(field(BODY)).toBeVisible();
    expect(field(BODY)).toHaveFocus();
  });

  it('matéria no ar com erro antigo no corpo aceita mudar o resto', async () => {
    await openArticle({ body: '\\negrito{antigo}' });
    type(TITLE, 'Título corrigido');
    await user.click(button('Salvar alterações'));
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
  });

  it('matéria no ar: a frase fala em salvar, sem oferecer rascunho', async () => {
    await openArticle();
    type(BODY, 'Um \\negrito{erro}');
    const list = await screen.findByRole('region', {
      name: 'Corrija 1 erro para salvar',
    });
    expect(list).not.toHaveTextContent('rascunho');
    await user.click(button('Salvar alterações'));
    expect(update).not.toHaveBeenCalled();
  });

  it('mostra até 50 e diz quantos faltam', async () => {
    openEditor();
    type(BODY, '\\x '.repeat(53));
    await screen.findByRole('region', {
      name: 'Corrija 53 erros para publicar',
    });
    expect(errorItems()).toHaveLength(51);
    expect(errorItems().at(-1)).toBe('Há mais 3 erros no corpo.');
  });

  it('\\artigo só acusa o endereço que o servidor diz que não está no ar', async () => {
    vi.mocked(articleService.get).mockImplementation((async (slug: string) => {
      if (slug === 'existe') return { data: { slug, status: 'published' } };
      if (slug === 'rascunho') return { data: { slug, status: 'draft' } };
      throw { response: { status: slug === 'sumiu' ? 404 : 500 } };
    }) as never);
    openEditor();
    type(
      BODY,
      ['existe', 'rascunho', 'sumiu', 'sem-rede']
        .map((slug) => `\\artigo{${slug}}{a}`)
        .join('\n\n'),
    );
    await waitFor(
      () =>
        expect(errorItems()).toEqual([
          expect.stringMatching(/^Linha 3: .*rascunho/),
          expect.stringMatching(/^Linha 5: .*sumiu/),
        ]),
      { timeout: 3000 },
    );
    expect(preview().querySelectorAll('mark')).toHaveLength(2);
  });
});

describe('Erros do servidor', () => {
  it('cada um aparece no seu campo, e o do corpo leva à linha', async () => {
    await openArticle({ status: 'draft' });
    type(BODY, 'Um\n\nDois\n\nTrês');
    update.mockRejectedValue(
      refusal({
        body: ['Linha 3: esta matéria saiu do ar'],
        cover_caption: ['A legenda é longa demais.'],
      }),
    );
    await user.click(button('Publicar'));
    await waitFor(() =>
      expect(errorItems()).toEqual(['Linha 3: esta matéria saiu do ar']),
    );
    expect(field('Legenda e crédito da capa *')).toHaveAccessibleDescription(
      'A legenda é longa demais.',
    );
    await waitFor(() => expect(field(BODY)).toHaveFocus());
    expect(field(BODY).selectionStart).toBe(4);

    // Ao mexer no campo, o erro dele já não vale.
    type(BODY, 'Outro texto');
    expect(screen.queryByRole('region', { name: /^Corrija/ })).toBeNull();
  });

  it('o que não é de um campo vai ao aviso do topo, que recebe o foco', async () => {
    await openArticle();
    update.mockRejectedValue({ response: { status: 500 } });
    await user.click(button('Salvar alterações'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('HTTP 500');
    expect(within(alert).queryByRole('list')).toBeNull();
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it('a matéria mudou enquanto estava aberta: diz por quê e guarda o texto', async () => {
    const detail =
      'Esta matéria mudou desde que você a abriu. Recarregue a página para ver a versão atual.';
    await openArticle();
    update.mockRejectedValue({ response: { status: 409, data: { detail } } });
    type(TITLE, 'O que eu escrevi');
    await user.click(button('Salvar alterações'));
    expect(await screen.findByRole('alert')).toHaveTextContent(detail);
    expect(field(TITLE)).toHaveValue('O que eu escrevi');
    expect(readDraftCopy<ArticleForm>('ana', '7')?.form.title).toBe(
      'O que eu escrevi',
    );
  });
});
