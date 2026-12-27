/**
 * Painel no celular (fatia 10c, P10): até 768 px, cada linha de Pessoas e de
 * Publicações vira um bloco, numa lista que o leitor de tela entende. Acima
 * disso, a tabela fica como era. O que é só CSS (cartões, rolagem) não se
 * testa aqui: o jsdom não calcula layout.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { toHaveNoViolations } from 'vitest-axe/dist/matchers.js';
import articleService, { type ApiArticle } from '@/services/articleService';
import moderationService from '@/services/moderationService';
import {
  USERS,
  makeUser,
  mockAuth,
  page,
  renderAdmin,
  stubViewport,
  summary,
  unstubViewport,
} from './helpers';

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  interface Assertion<T = any> {
    toHaveNoViolations(): T;
  }
}

expect.extend({ toHaveNoViolations });

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/moderationService', () => ({
  default: {
    listUsers: vi.fn(),
    getUserSummary: vi.fn(),
    listBans: vi.fn(),
    listBanRequests: vi.fn(),
    ban: vi.fn(),
    createBanRequest: vi.fn(),
  },
}));
vi.mock('@/services/metricsService', () => ({ default: { get: vi.fn() } }));
vi.mock('@/services/articleService', () => ({
  default: { list: vi.fn(), getCachedCategories: vi.fn(), remove: vi.fn() },
}));

const PEOPLE = '/admin/usuarios';
const POSTS = '/admin/publicacoes';

/** Último celular ou tablet com blocos, e a primeira largura com tabela. */
const PHONE = 390;
const LAST_BLOCK = 768;
const FIRST_TABLE = 769;

const ANA = makeUser('1', 'editor', 'Ana Souza');

function makeArticle(
  slug: string,
  title: string,
  overrides: Partial<ApiArticle> = {},
): ApiArticle {
  return {
    id: slug,
    slug,
    title,
    excerpt: `Resumo de ${title}`,
    cover_image: null,
    author: USERS[2],
    category: { id: 1, name: 'Música', slug: 'musica' } as never,
    status: 'published',
    is_featured: false,
    view_count: 0,
    comment_count: 0,
    published_at: '2026-12-20T12:00:00Z',
    created_at: '2026-11-02T12:00:00Z',
    ...overrides,
  };
}

const ARTICLES = [
  makeArticle('funk', 'Funk na ONU'),
  makeArticle('anime', 'Anime e diplomacia', {
    status: 'draft',
    published_at: null,
    author: ANA,
  }),
];

/** A lista de blocos, pelo título da seção que a contém. */
const blocks = async (sectionName: RegExp) =>
  within(await screen.findByRole('region', { name: sectionName })).findByRole(
    'list',
  );
const people = () => blocks(/^Usuários ativos/);
const posts = () => blocks(/^Publicações/);
const block = (list: HTMLElement, text: string) => {
  const item = within(list)
    .getAllByRole('listitem')
    .find((li) => li.textContent?.includes(text));
  if (!item) throw new Error(`Sem bloco para "${text}"`);
  return within(item);
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(moderationService.listUsers).mockReturnValue(page(USERS));
  vi.mocked(moderationService.getUserSummary).mockReturnValue(
    summary({ total: 4, active: 4, staff: 2, banned: 0 }),
  );
  vi.mocked(moderationService.listBans).mockReturnValue(page([]));
  vi.mocked(moderationService.listBanRequests).mockReturnValue(page([]));
  vi.mocked(moderationService.ban).mockResolvedValue({} as never);
  vi.mocked(articleService.list).mockReturnValue(page(ARTICLES));
  vi.mocked(articleService.getCachedCategories).mockResolvedValue([]);
  vi.mocked(articleService.remove).mockResolvedValue({} as never);
});

afterEach(unstubViewport);

describe('Pessoas no celular', () => {
  it('cada pessoa é um item de lista, com nome, cargo e @', async () => {
    mockAuth('admin');
    stubViewport(PHONE);
    renderAdmin(PEOPLE);

    const list = await people();
    expect(within(list).getAllByRole('listitem')).toHaveLength(USERS.length);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const lia = block(list, 'Lia Prado');
    expect(lia.getByText('Leitor')).toBeInTheDocument();
    expect(lia.getByText('@lia')).toBeInTheDocument();
  });

  it('data de entrada, publicações e e-mail não entram no bloco', async () => {
    mockAuth('admin');
    stubViewport(PHONE);
    renderAdmin(PEOPLE);

    const list = await people();
    expect(list).not.toHaveTextContent(/\d{2}\/\d{2}\/\d{4}/);
    expect(list).not.toHaveTextContent('—');
    expect(list).not.toHaveTextContent('lia@example.com');
  });

  // Com `list-style: none`, o VoiceOver só anuncia a lista se o papel
  // estiver escrito.
  it('o papel de lista está escrito no elemento', async () => {
    mockAuth('admin');
    stubViewport(PHONE);
    renderAdmin(PEOPLE);
    expect(await people()).toHaveAttribute('role', 'list');
  });

  it('admin bane pelo bloco; dev e admin continuam sem botão', async () => {
    const ue = userEvent.setup();
    mockAuth('admin');
    stubViewport(PHONE);
    renderAdmin(PEOPLE);

    const list = await people();
    expect(block(list, 'Diego Lima').queryByRole('button')).toBeNull();
    expect(block(list, 'Bruna Reis').queryByRole('button')).toBeNull();

    await ue.click(
      block(list, 'Lia Prado').getByRole('button', { name: 'Banir' }),
    );
    expect(await screen.findByRole('dialog')).toHaveTextContent('Lia Prado');
  });

  it('editor pede banimento, vê o que já pediu e não se pede', async () => {
    mockAuth('editor');
    vi.mocked(moderationService.listUsers).mockReturnValue(
      page([
        ANA,
        USERS[3],
        { ...makeUser('14', 'user', 'Rui Costa'), ban_requested: true },
      ]),
    );
    stubViewport(PHONE);
    renderAdmin(PEOPLE);

    const list = await people();
    expect(block(list, 'Ana Souza').queryByRole('button')).toBeNull();
    expect(
      block(list, 'Lia Prado').getByRole('button', {
        name: 'Solicitar banimento',
      }),
    ).toBeEnabled();
    const rui = block(list, 'Rui Costa');
    expect(rui.getByText('Banimento solicitado')).toBeInTheDocument();
    expect(rui.queryByRole('button')).toBeNull();
  });

  it('a troca acontece entre 768 e 769 px, também ao girar a tela', async () => {
    mockAuth('admin');
    const viewport = stubViewport(LAST_BLOCK);
    renderAdmin(PEOPLE);
    await people();

    viewport.resize(FIRST_TABLE);
    const table = screen.getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Usuário', 'Cargo', 'Membro desde', 'Publicações', 'Ações']);
    expect(within(table).getByText('lia@example.com')).toBeInTheDocument();

    viewport.resize(LAST_BLOCK);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(await people()).toBeInTheDocument();
  });

  it('axe não acha problema', async () => {
    mockAuth('admin');
    stubViewport(PHONE);
    renderAdmin(PEOPLE);
    expect(await axe(await people())).toHaveNoViolations();
  });
});

describe('Publicações no celular', () => {
  it('cada publicação é um item, com título, status e data', async () => {
    mockAuth('admin');
    stubViewport(PHONE);
    renderAdmin(POSTS);

    const list = await posts();
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(list).toHaveAttribute('role', 'list');

    const funk = block(list, 'Funk na ONU');
    expect(funk.getByRole('link', { name: 'Funk na ONU' })).toHaveAttribute(
      'href',
      '/noticia/funk',
    );
    expect(funk.getByText(/Publicado/)).toBeInTheDocument();
    expect(funk.getByText(/20 de dez/)).toBeInTheDocument();

    // Rascunho não tem data de publicação: vale a de criação.
    const anime = block(list, 'Anime e diplomacia');
    expect(anime.getByText(/Rascunho/)).toBeInTheDocument();
    expect(anime.getByText(/02 de nov/)).toBeInTheDocument();
  });

  it('autor, categoria e resumo não entram no bloco', async () => {
    mockAuth('admin');
    stubViewport(PHONE);
    renderAdmin(POSTS);

    const list = await posts();
    expect(list).not.toHaveTextContent('Caio Melo');
    expect(list).not.toHaveTextContent('Música');
    expect(list).not.toHaveTextContent('Resumo de');
  });

  it('editor só tem ações na própria publicação', async () => {
    mockAuth('editor');
    stubViewport(PHONE);
    renderAdmin(POSTS);

    const list = await posts();
    expect(block(list, 'Funk na ONU').queryByRole('button')).toBeNull();
    const own = block(list, 'Anime e diplomacia');
    expect(own.getByRole('button', { name: 'Editar' })).toBeEnabled();
    expect(own.getByRole('button', { name: 'Excluir' })).toBeEnabled();
  });

  it('excluir pede confirmação no bloco e resiste a girar a tela', async () => {
    const ue = userEvent.setup();
    mockAuth('admin');
    const viewport = stubViewport(PHONE);
    renderAdmin(POSTS);

    const funk = block(await posts(), 'Funk na ONU');
    await ue.click(funk.getByRole('button', { name: 'Excluir' }));
    await ue.click(funk.getByRole('button', { name: 'Cancelar' }));
    expect(articleService.remove).not.toHaveBeenCalled();

    await ue.click(funk.getByRole('button', { name: 'Excluir' }));
    viewport.resize(FIRST_TABLE);
    await ue.click(
      within(screen.getByRole('table')).getByRole('button', {
        name: 'Confirmar',
      }),
    );
    await waitFor(() =>
      expect(articleService.remove).toHaveBeenCalledWith('funk'),
    );
  });

  it('acima de 768 px continua a tabela de seis colunas', async () => {
    mockAuth('admin');
    stubViewport(FIRST_TABLE);
    renderAdmin(POSTS);

    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(6);
    expect(within(table).getByText('Resumo de Funk na ONU')).toBeVisible();
  });

  it('axe não acha problema', async () => {
    mockAuth('admin');
    stubViewport(PHONE);
    renderAdmin(POSTS);
    expect(await axe(await posts())).toHaveNoViolations();
  });
});
