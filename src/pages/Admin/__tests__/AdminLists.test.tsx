/**
 * Listas do Painel no servidor (fatia 10b, P9): página, busca e cargo pela
 * API e no endereço, cartões com a contagem do banco inteiro e "Banimento
 * solicitado" na linha do editor.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import moderationService from '@/services/moderationService';
import type { ApiUser } from '@/services/authService';
import {
  USERS,
  crowd,
  makeUser,
  mockAuth,
  page,
  renderAdmin,
  serve,
  summary,
} from './helpers';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/moderationService', () => ({
  default: {
    listUsers: vi.fn(),
    getUserSummary: vi.fn(),
    listBans: vi.fn(),
    listBanRequests: vi.fn(),
    ban: vi.fn(),
    unban: vi.fn(),
    createBanRequest: vi.fn(),
    decideBanRequest: vi.fn(),
  },
}));
vi.mock('@/services/metricsService', () => ({ default: { get: vi.fn() } }));

const PEOPLE = '/admin/usuarios';
const BANS = '/admin/usuarios/banimentos';

const api = vi.mocked(moderationService);
const query = () => screen.getByTestId('consulta').textContent;
const footer = () =>
  within(screen.getByRole('navigation', { name: 'Paginação' }));
const next = () => footer().getByRole('button', { name: 'Próxima' });
const previous = () => footer().getByRole('button', { name: 'Anterior' });
const searchBox = () =>
  screen.getByRole('searchbox', { name: 'Buscar usuário' });
const back = () => screen.getByText('Voltar do navegador');

/**
 * A caixa só busca depois de uma pausa na digitação. Com a máquina ocupada, a
 * pausa mais a lista nova passam do 1 s que a Testing Library espera.
 */
const AFTER_TYPING = { timeout: 3000 };

const row = (name: string) =>
  within(screen.getByText(name).closest('tr') as HTMLElement);

/** Busca e cargo como o backend faz, sem o e-mail. */
const matchesUser = (user: ApiUser, params: Record<string, string>) =>
  (!params.role || user.role === params.role) &&
  (!params.search ||
    `${user.full_name} ${user.username}`
      .toLowerCase()
      .includes(params.search.toLowerCase()));

const banOf = (user: ApiUser, n: number) => ({
  id: `b${n}`,
  user: { ...user, email: undefined },
  banned_by: USERS[1],
  unbanned_by: null,
  reason: `Motivo ${n}`,
  trigger_message: '',
  created_at: '2026-12-20T12:00:00Z',
  expires_at: null,
  is_active: true,
  unbanned_at: null,
});

const requestOf = (user: ApiUser, n: number) => ({
  id: `r${n}`,
  target: { ...user, email: undefined },
  requested_by: USERS[2],
  reason: `Pedido ${n}`,
  trigger_message: '',
  status: 'pending',
  decided_by: null,
  decided_at: null,
  decision_note: '',
  created_at: '2026-12-20T12:00:00Z',
});

const matchesTarget = (
  item: { target: ApiUser },
  params: Record<string, string>,
) => matchesUser(item.target, { search: params.search ?? '' });

/** Resposta que o teste solta quando quiser. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetAllMocks();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  mockAuth('admin');
  api.listUsers.mockImplementation(serve(crowd(57), matchesUser));
  api.getUserSummary.mockReturnValue(
    summary({ total: 60, active: 57, staff: 2, banned: 3 }),
  );
  api.listBans.mockReturnValue(page([]));
  api.listBanRequests.mockReturnValue(page([]));
  api.ban.mockResolvedValue({} as never);
  api.unban.mockResolvedValue({} as never);
  api.createBanRequest.mockResolvedValue({} as never);
  api.decideBanRequest.mockResolvedValue({} as never);
});

describe('Pessoas — página no endereço', () => {
  it('próxima e anterior trocam a página, o endereço e a lista', async () => {
    const user = userEvent.setup();
    renderAdmin(PEOPLE);

    expect(await screen.findByText('Pessoa01 Silva')).toBeInTheDocument();
    expect(api.listUsers).toHaveBeenCalledExactlyOnceWith({
      is_banned: 'false',
    });
    expect(footer().getByText('Mostrando 1–20 de 57')).toBeInTheDocument();
    expect(footer().getByText('Página 1 de 3')).toBeInTheDocument();
    expect(previous()).toBeDisabled();

    await user.click(next());
    expect(await screen.findByText('Pessoa21 Silva')).toBeInTheDocument();
    expect(screen.queryByText('Pessoa01 Silva')).not.toBeInTheDocument();
    expect(query()).toBe('?pagina=2');
    expect(footer().getByText('Mostrando 21–40 de 57')).toBeInTheDocument();
    expect(footer().getByText('Página 2 de 3')).toBeInTheDocument();

    await user.click(previous());
    expect(await screen.findByText('Pessoa01 Silva')).toBeInTheDocument();
    expect(query()).toBe('');
  });

  it('o título conta todas as pessoas, não as da página', async () => {
    renderAdmin(PEOPLE);
    await screen.findByText('Pessoa01 Silva');
    expect(
      screen.getByRole('heading', { level: 2, name: /Usuários ativos/ }),
    ).toHaveTextContent(/57$/);
  });

  it('recarregar na última página mantém o lugar', async () => {
    renderAdmin(`${PEOPLE}?pagina=3`);
    expect(await screen.findByText('Pessoa57 Silva')).toBeInTheDocument();
    expect(api.listUsers).toHaveBeenCalledExactlyOnceWith({
      is_banned: 'false',
      page: '3',
    });
    expect(footer().getByText('Mostrando 41–57 de 57')).toBeInTheDocument();
    expect(next()).toBeDisabled();
    expect(previous()).toBeEnabled();
  });

  it('Voltar volta uma página', async () => {
    const user = userEvent.setup();
    renderAdmin(PEOPLE);
    await screen.findByText('Pessoa01 Silva');
    await user.click(next());
    await screen.findByText('Pessoa21 Silva');
    await user.click(next());
    await screen.findByText('Pessoa41 Silva');

    await user.click(back());
    expect(await screen.findByText('Pessoa21 Silva')).toBeInTheDocument();
    expect(query()).toBe('?pagina=2');
    await user.click(back());
    expect(await screen.findByText('Pessoa01 Silva')).toBeInTheDocument();
    expect(query()).toBe('');
  });

  it('página além da última leva para a última, sem prender o Voltar', async () => {
    const user = userEvent.setup();
    renderAdmin('/', `${PEOPLE}?pagina=9`);
    expect(await screen.findByText('Pessoa57 Silva')).toBeInTheDocument();
    expect(query()).toBe('?pagina=3');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    await user.click(back());
    expect(screen.getByText('Fora do Painel')).toBeInTheDocument();
  });

  it.each(['abc', '0', '-2', '1.5', '1e1', '', '99999999999999999999'])(
    '?pagina=%s abre a primeira página',
    async (value) => {
      renderAdmin(`${PEOPLE}?pagina=${value}`);
      expect(await screen.findByText('Pessoa01 Silva')).toBeInTheDocument();
      expect(api.listUsers).toHaveBeenCalledExactlyOnceWith({
        is_banned: 'false',
      });
    },
  );

  it('enquanto a página carrega, a lista anterior fica e os botões esperam', async () => {
    const user = userEvent.setup();
    renderAdmin(PEOPLE);
    await screen.findByText('Pessoa01 Silva');
    const slow = deferred<never>();
    api.listUsers.mockReturnValueOnce(slow.promise as never);

    await user.click(next());
    expect(query()).toBe('?pagina=2');
    expect(screen.getByText('Pessoa01 Silva')).toBeInTheDocument();
    expect(
      screen.getByRole('table').closest('[aria-busy="true"]'),
    ).not.toBeNull();
    expect(next()).toBeDisabled();
    expect(previous()).toBeDisabled();

    await act(async () => slow.resolve((await page(USERS, 57)) as never));
    expect(await screen.findByText('Lia Prado')).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('trocar de página leva o foco e a tela para o começo da lista', async () => {
    const user = userEvent.setup();
    renderAdmin(PEOPLE);
    await screen.findByText('Pessoa01 Silva');
    await user.click(next());
    const title = screen.getByRole('heading', { name: /Usuários ativos/ });
    expect(title).toHaveFocus();
    expect(title.scrollIntoView).toHaveBeenCalled();
    await screen.findByText('Pessoa21 Silva');
    expect(title).toHaveFocus();
  });

  it('erro mostra aviso e "Tentar de novo", não "Nenhum usuário"', async () => {
    const user = userEvent.setup();
    api.listUsers.mockRejectedValueOnce(new Error('fora do ar'));
    renderAdmin(PEOPLE);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Erro ao carregar usuários.',
    );
    expect(screen.queryByText('Nenhum usuário encontrado.')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Pessoa01 Silva')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Pessoas — busca e cargo', () => {
  beforeEach(() => {
    api.listUsers.mockImplementation(
      serve([...USERS, ...crowd(57)], matchesUser),
    );
  });

  it('a busca espera parar de digitar e volta para a página 1', async () => {
    const user = userEvent.setup();
    renderAdmin(`${PEOPLE}?pagina=2`);
    await screen.findByText('Pessoa17 Silva');

    await user.type(searchBox(), 'prado');
    expect(
      await screen.findByText('Lia Prado', {}, AFTER_TYPING),
    ).toBeInTheDocument();
    expect(query()).toBe('?busca=prado');
    expect(api.listUsers).toHaveBeenCalledTimes(2);
    expect(api.listUsers).toHaveBeenLastCalledWith({
      is_banned: 'false',
      search: 'prado',
    });
    expect(footer().getByText('Mostrando 1–1 de 1')).toBeInTheDocument();
  });

  it('refinar a busca não enche o histórico, e Voltar limpa a caixa', async () => {
    const user = userEvent.setup();
    renderAdmin(PEOPLE);
    await screen.findByText('Lia Prado');

    await user.type(searchBox(), 'li');
    await waitFor(() => expect(query()).toBe('?busca=li'), AFTER_TYPING);
    await user.type(searchBox(), 'a');
    await waitFor(() => expect(query()).toBe('?busca=lia'), AFTER_TYPING);
    expect(searchBox()).toHaveValue('lia');
    expect(searchBox()).toHaveFocus();

    await user.click(back());
    await waitFor(() => expect(query()).toBe(''));
    expect(searchBox()).toHaveValue('');
  });

  it('apagar a busca traz a lista inteira de volta', async () => {
    const user = userEvent.setup();
    renderAdmin(`${PEOPLE}?busca=prado`);
    await screen.findByText('Lia Prado');
    expect(screen.queryByText('Pessoa01 Silva')).not.toBeInTheDocument();
    await user.clear(searchBox());
    expect(
      await screen.findByText('Pessoa01 Silva', {}, AFTER_TYPING),
    ).toBeInTheDocument();
    expect(query()).toBe('');
  });

  it('o @ do começo não vai para a API, que busca pelo nome de usuário', async () => {
    const user = userEvent.setup();
    renderAdmin(PEOPLE);
    await screen.findByText('Lia Prado');
    await user.type(searchBox(), '@caio');
    await waitFor(
      () =>
        expect(api.listUsers).toHaveBeenLastCalledWith({
          is_banned: 'false',
          search: 'caio',
        }),
      AFTER_TYPING,
    );
    expect(searchBox()).toHaveValue('@caio');
  });

  it('o filtro de cargo vai para o endereço, mantém a busca e zera a página', async () => {
    const user = userEvent.setup();
    renderAdmin(`${PEOPLE}?busca=silva&pagina=2`);
    await screen.findByText('Pessoa21 Silva');
    const select = screen.getByRole('combobox', { name: 'Cargo' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Todos', 'Dev', 'Admin', 'Editor', 'Leitor']);

    await user.selectOptions(select, 'Leitor');
    expect(await screen.findByText('Pessoa01 Silva')).toBeInTheDocument();
    expect(query()).toBe('?busca=silva&cargo=user');
    expect(api.listUsers).toHaveBeenLastCalledWith({
      is_banned: 'false',
      search: 'silva',
      role: 'user',
    });

    await user.click(back());
    expect(await screen.findByText('Pessoa21 Silva')).toBeInTheDocument();
    expect(select).toHaveValue('');
  });

  it('recarregar mantém busca, cargo e página', async () => {
    renderAdmin(`${PEOPLE}?busca=silva&cargo=user&pagina=2`);
    expect(await screen.findByText('Pessoa21 Silva')).toBeInTheDocument();
    expect(searchBox()).toHaveValue('silva');
    expect(screen.getByRole('combobox', { name: 'Cargo' })).toHaveValue('user');
    expect(api.listUsers).toHaveBeenCalledExactlyOnceWith({
      is_banned: 'false',
      search: 'silva',
      role: 'user',
      page: '2',
    });
  });

  it('cargo que não existe é ignorado', async () => {
    renderAdmin(`${PEOPLE}?cargo=rei`);
    expect(await screen.findByText('Lia Prado')).toBeInTheDocument();
    expect(api.listUsers).toHaveBeenCalledExactlyOnceWith({
      is_banned: 'false',
    });
  });

  it('resposta atrasada não troca a lista mais nova', async () => {
    const user = userEvent.setup();
    renderAdmin(PEOPLE);
    await screen.findByText('Lia Prado');
    const slow = deferred<never>();
    api.listUsers.mockReturnValueOnce(slow.promise as never);

    await user.type(searchBox(), 'bruna');
    await waitFor(() => expect(query()).toBe('?busca=bruna'), AFTER_TYPING);
    await user.clear(searchBox());
    await user.type(searchBox(), 'caio');
    await waitFor(
      () => expect(screen.queryByText('Lia Prado')).not.toBeInTheDocument(),
      AFTER_TYPING,
    );
    expect(screen.getByText('Caio Melo')).toBeInTheDocument();

    await act(async () => slow.resolve((await page([USERS[1]])) as never));
    expect(screen.getByText('Caio Melo')).toBeInTheDocument();
    expect(screen.queryByText('Bruna Reis')).not.toBeInTheDocument();
  });

  it('nada encontrado: avisa, sem rodapé', async () => {
    renderAdmin(`${PEOPLE}?busca=ninguem`);
    expect(
      await screen.findByText('Nenhum usuário encontrado.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Paginação' }),
    ).not.toBeInTheDocument();
  });

  it('trocar de seção começa sem busca', async () => {
    const user = userEvent.setup();
    renderAdmin(`${PEOPLE}?busca=prado`);
    await screen.findByText('Lia Prado');
    await user.click(screen.getByRole('tab', { name: 'Banimentos' }));
    await screen.findByText('Nenhum banimento registrado.');
    expect(query()).toBe('');
    expect(searchBox()).toHaveValue('');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

describe('cartões de Usuários', () => {
  const cards = () =>
    [...document.querySelectorAll('.admin__stat-card')].map((card) => [
      card.querySelector('dt')!.textContent,
      card.querySelector('dd')!.textContent,
    ]);

  it('admin vê os quatro, com os números do banco inteiro', async () => {
    api.getUserSummary.mockReturnValue(
      summary({ total: 1234, active: 1230, staff: 5, banned: 4 }),
    );
    renderAdmin(PEOPLE);
    await screen.findByText('Pessoa01 Silva');
    expect(cards()).toEqual([
      ['Total de usuários', '1.234'],
      ['Usuários ativos', '1.230'],
      ['Contas suspensas', '4'],
      ['Staff (Dev + Admin)', '5'],
    ]);
  });

  it('editor não vê "Contas suspensas"', async () => {
    mockAuth('editor');
    api.getUserSummary.mockReturnValue(
      summary({ total: 60, active: 57, staff: 2 }),
    );
    renderAdmin(PEOPLE);
    await screen.findByText('Pessoa01 Silva');
    expect(cards()).toEqual([
      ['Total de usuários', '60'],
      ['Usuários ativos', '57'],
      ['Staff (Dev + Admin)', '2'],
    ]);
  });

  it('a busca não muda os números', async () => {
    renderAdmin(`${PEOPLE}?busca=pessoa01`);
    await screen.findByText('Pessoa01 Silva');
    expect(cards()[0]).toEqual(['Total de usuários', '60']);
    expect(api.getUserSummary).toHaveBeenCalledOnce();
  });

  it('banir atualiza os cartões e a lista, na mesma página', async () => {
    const user = userEvent.setup();
    renderAdmin(`${PEOPLE}?pagina=2`);
    await screen.findByText('Pessoa21 Silva');
    api.getUserSummary.mockReturnValue(
      summary({ total: 60, active: 56, staff: 2, banned: 4 }),
    );
    await user.click(
      row('Pessoa21 Silva').getByRole('button', { name: 'Banir' }),
    );
    await user.type(screen.getByLabelText(/Motivo do banimento/), 'Spam');
    await user.click(
      screen.getByRole('button', { name: 'Confirmar banimento' }),
    );
    await waitFor(() => expect(cards()[2]).toEqual(['Contas suspensas', '4']));
    expect(query()).toBe('?pagina=2');
    expect(api.listUsers).toHaveBeenCalledTimes(2);
  });

  it('se o resumo falha, mostra traço e avisa', async () => {
    api.getUserSummary.mockRejectedValue(new Error('fora do ar'));
    renderAdmin(PEOPLE);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Erro ao carregar os números de usuários.',
    );
    expect(cards()[0]).toEqual(['Total de usuários', '—']);
  });
});

describe('Banimentos — banidos e pedidos', () => {
  const people = crowd(25);
  const bans = people.map(banOf);
  const requests = people.map(requestOf);

  beforeEach(() => {
    api.listBans.mockImplementation(
      serve(bans, (ban, params) =>
        matchesUser(ban.user, { search: params.search ?? '' }),
      ) as never,
    );
    api.listBanRequests.mockImplementation(
      serve(requests, matchesTarget) as never,
    );
    api.getUserSummary.mockReturnValue(
      summary({ total: 60, active: 35, staff: 2, banned: 25 }),
    );
  });

  const innerTab = (name: RegExp) => screen.getByRole('tab', { name });

  it('banidos: página e busca pela API, com o @ quando não vem e-mail', async () => {
    const user = userEvent.setup();
    renderAdmin(BANS);
    expect(await screen.findByText('Pessoa01 Silva')).toBeInTheDocument();
    expect(screen.getByText('@pessoa01')).toBeInTheDocument();
    expect(footer().getByText('Mostrando 1–20 de 25')).toBeInTheDocument();

    await user.click(next());
    expect(await screen.findByText('Pessoa21 Silva')).toBeInTheDocument();
    expect(query()).toBe('?pagina=2');
    expect(api.listBans).toHaveBeenLastCalledWith({ page: '2' });

    await user.type(searchBox(), 'pessoa03');
    expect(
      await screen.findByText('Pessoa03 Silva', {}, AFTER_TYPING),
    ).toBeInTheDocument();
    expect(query()).toBe('?busca=pessoa03');
    expect(api.listBans).toHaveBeenLastCalledWith({ search: 'pessoa03' });
  });

  it('?lista=pedidos abre os pedidos e não carrega os banidos', async () => {
    renderAdmin(`${BANS}?lista=pedidos&pagina=2`);
    expect(await screen.findByText('Pedido 24')).toBeInTheDocument();
    expect(innerTab(/Solicitações/)).toHaveAttribute('aria-selected', 'true');
    expect(footer().getByText('Mostrando 21–25 de 25')).toBeInTheDocument();
    expect(api.listBanRequests).toHaveBeenCalledWith({
      status: 'pending',
      page: '2',
    });
    expect(api.listBans).not.toHaveBeenCalled();
  });

  it('trocar de lista entra no endereço, mantém a busca e zera a página', async () => {
    const user = userEvent.setup();
    renderAdmin(`${BANS}?busca=silva&pagina=2`);
    await screen.findByText('Motivo 20');

    await user.click(innerTab(/Solicitações/));
    expect(await screen.findByText('Pedido 0')).toBeInTheDocument();
    expect(query()).toBe('?busca=silva&lista=pedidos');
    expect(searchBox()).toHaveValue('silva');
    expect(api.listBanRequests).toHaveBeenLastCalledWith({
      status: 'pending',
      search: 'silva',
    });

    await user.click(back());
    expect(await screen.findByText('Motivo 20')).toBeInTheDocument();
    expect(innerTab(/Usuários banidos/)).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('os números das abas são os totais, mesmo com busca', async () => {
    renderAdmin(`${BANS}?lista=pedidos&busca=pessoa02`);
    await screen.findByText('Pedido 1');
    expect(footer().getByText('Mostrando 1–1 de 1')).toBeInTheDocument();
    expect(innerTab(/Usuários banidos/)).toHaveTextContent(/25$/);
    expect(innerTab(/Solicitações/)).toHaveTextContent(/25$/);
    expect(
      screen.getByRole('link', {
        name: 'Usuários 25 pedidos de banimento pendentes',
      }),
    ).toBeInTheDocument();
  });

  it('decidir o último pedido da página volta para a página que existe', async () => {
    const user = userEvent.setup();
    const open = requests.slice(0, 21);
    api.listBanRequests.mockImplementation(((params: never) =>
      serve(open, matchesTarget)(params)) as never);
    api.decideBanRequest.mockImplementation((async () => {
      open.pop();
      return {};
    }) as never);
    renderAdmin(`${BANS}?lista=pedidos&pagina=2`);
    await screen.findByText('Pedido 20');

    await user.click(screen.getByRole('button', { name: 'Rejeitar' }));
    expect(await screen.findByText('Pedido 0')).toBeInTheDocument();
    expect(query()).toBe('?lista=pedidos');
    expect(footer().getByText('Mostrando 1–20 de 20')).toBeInTheDocument();
    expect(innerTab(/Solicitações/)).toHaveTextContent(/20$/);
  });

  it('desbanir mostra o @ no aviso e atualiza a lista', async () => {
    const user = userEvent.setup();
    renderAdmin(BANS);
    await screen.findByText('Pessoa01 Silva');
    await user.click(screen.getAllByRole('button', { name: 'Desbanir' })[0]);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('@pessoa01')).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Desbanir usuário' }));
    expect(api.unban).toHaveBeenCalledExactlyOnceWith('b0');
    await waitFor(() => expect(api.listBans).toHaveBeenCalledTimes(2));
    expect(api.getUserSummary).toHaveBeenCalledTimes(2);
  });

  it('lista vazia por causa da busca não diz que não há banimentos', async () => {
    renderAdmin(`${BANS}?busca=ninguem`);
    expect(
      await screen.findByText('Nenhum banimento encontrado para a busca.'),
    ).toBeInTheDocument();
  });
});

describe('Pessoas vista pelo editor — "Banimento solicitado"', () => {
  const LABEL = 'Banimento solicitado';
  const ASK = 'Solicitar banimento';

  beforeEach(() => mockAuth('editor'));

  it('a linha com pedido em aberto mostra o aviso no lugar do botão', async () => {
    api.listUsers.mockReturnValue(
      page([
        { ...USERS[2], ban_requested: false },
        { ...USERS[3], ban_requested: true },
      ]),
    );
    renderAdmin(PEOPLE);
    await screen.findByText('Lia Prado');
    expect(row('Lia Prado').getByText(LABEL)).toBeInTheDocument();
    expect(row('Lia Prado').queryByRole('button')).not.toBeInTheDocument();
    expect(
      row('Caio Melo').getByRole('button', { name: ASK }),
    ).toBeInTheDocument();
    expect(row('Caio Melo').queryByText(LABEL)).not.toBeInTheDocument();
  });

  it('o aviso aparece logo depois de enviar o pedido', async () => {
    const user = userEvent.setup();
    const people = crowd(25).map((p) => ({ ...p, ban_requested: false }));
    api.listUsers.mockImplementation(((params: never) =>
      serve(people, matchesUser)(params)) as never);
    api.createBanRequest.mockImplementation((async (payload: {
      target_id: string;
    }) => {
      people.find((p) => p.id === payload.target_id)!.ban_requested = true;
      return {};
    }) as never);
    renderAdmin(`${PEOPLE}?pagina=2`);
    await screen.findByText('Pessoa22 Silva');

    await user.click(row('Pessoa22 Silva').getByRole('button', { name: ASK }));
    await user.type(screen.getByLabelText(/Motivo do banimento/), 'Ofensas');
    await user.click(
      screen.getByRole('button', { name: 'Enviar solicitação' }),
    );
    await waitFor(() =>
      expect(row('Pessoa22 Silva').getByText(LABEL)).toBeInTheDocument(),
    );
    expect(query()).toBe('?pagina=2');
    expect(api.listBanRequests).not.toHaveBeenCalled();
  });

  it('a própria linha não tem "Solicitar banimento"', async () => {
    // A conta logada nos testes é a de id '1'.
    api.listUsers.mockReturnValue(
      page([makeUser('1', 'editor', 'Ana Souza'), USERS[2]]),
    );
    renderAdmin(PEOPLE);
    await screen.findByText('Caio Melo');
    const table = within(screen.getByRole('table'));
    expect(table.getAllByRole('button', { name: ASK })).toHaveLength(1);
    expect(
      row('Caio Melo').getByRole('button', { name: ASK }),
    ).toBeInTheDocument();
  });

  it('para o admin, o pedido em aberto não tira o "Banir"', async () => {
    mockAuth('admin');
    api.listUsers.mockReturnValue(page([{ ...USERS[3], ban_requested: true }]));
    renderAdmin(PEOPLE);
    await screen.findByText('Lia Prado');
    expect(
      row('Lia Prado').getByRole('button', { name: 'Banir' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(LABEL)).not.toBeInTheDocument();
  });
});
