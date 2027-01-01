/**
 * Papéis e permissões (Fatia 10d-2, ADR-054): a tabela vem da API e cada
 * célula é um botão. O servidor é simulado pela mesma regra da demo.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  permissionService,
  type PermissionChange,
  type PermissionCode,
  type RoleKey,
} from '@/services/permissionService';
import {
  cellFor,
  cellKey,
  permissionTable,
  type ChangedPermissions,
} from '@/mocks/demo/permissions';
import { RolesPermissions } from '../RolesPermissions';
import { mockAuth, refusal } from './helpers';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/services/permissionService', async (original) => ({
  ...(await original<typeof import('@/services/permissionService')>()),
  permissionService: { table: vi.fn(), change: vi.fn() },
}));

const CANNOT_GRANT =
  'Seu cargo não tem esta permissão, por isso você não pode concedê-la.';
const DEV_LOCK = 'O cargo Dev tem sempre todas as permissões.';

let changed: ChangedPermissions;
let viewer: { role: RoleKey; is_banned: boolean };

/** Abre a tela como `role`, com o que já foi mudado no servidor. */
async function open(role: RoleKey, saved: ChangedPermissions = {}) {
  changed = saved;
  viewer = { role, is_banned: false };
  const auth = mockAuth(role);
  render(<RolesPermissions />, { wrapper: MemoryRouter });
  await screen.findByRole('table');
  return { auth, user: userEvent.setup() };
}

const toggle = (name: string) => screen.getByRole('button', { name });
const pressed = (name: string) =>
  toggle(name).getAttribute('aria-pressed') === 'true';
const live = () => screen.getByRole('status');
const tab = (name: string) => screen.getByRole('tab', { name });

/** Uma resposta que o teste solta quando quiser. */
function hold() {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { gate, release };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(permissionService.table).mockImplementation(
    () => Promise.resolve({ data: permissionTable(changed, viewer) }) as never,
  );
  vi.mocked(permissionService.change).mockImplementation(((
    change: PermissionChange,
  ) => {
    changed[cellKey(change.role, change.permission)] = change.allowed;
    return Promise.resolve({
      data: {
        ...change,
        ...cellFor(changed, viewer, change.role, change.permission),
      },
    });
  }) as never);
});

describe('Papéis e permissões — aba Geral', () => {
  // [Dev, Administrador, Editor, Leitor], os valores iniciais dos ADR-054 e 052.
  const INITIAL: [string, number[]][] = [
    ['Comentar e curtir', [1, 1, 1, 1]],
    ['Excluir o próprio comentário', [1, 1, 1, 1]],
    ['Excluir comentário de outra pessoa', [1, 1, 0, 0]],
    ['Ver a lista de usuários', [1, 1, 1, 0]],
    ['Ver o e-mail dos usuários', [1, 1, 0, 0]],
    ['Solicitar banimento de leitor ou editor', [1, 1, 1, 0]],
    ['Aprovar ou rejeitar pedidos de banimento', [1, 1, 0, 0]],
    ['Banir e desbanir leitor ou editor', [1, 1, 0, 0]],
    ['Banir e desbanir admin', [1, 0, 0, 0]],
    ['Criar publicações e ver rascunhos', [1, 1, 1, 0]],
    ['Editar e excluir as próprias publicações', [1, 1, 1, 0]],
    ['Editar publicações de outras pessoas', [1, 1, 0, 0]],
    ['Excluir publicações de outras pessoas', [1, 1, 0, 0]],
    ['Aprovar alterações e destaques', [1, 1, 0, 0]],
    ['Entrar no Painel', [1, 1, 1, 0]],
    ['Ver métricas', [1, 1, 0, 0]],
    ['Gerenciar permissões', [1, 1, 0, 0]],
  ];

  it('mostra as 17 permissões em três grupos, uma coluna por cargo', async () => {
    await open('dev');
    expect(
      screen.getAllByRole('columnheader').map((cell) => cell.textContent),
    ).toEqual(['Permissão', 'Dev', 'Admin', 'Editor', 'Leitor']);
    for (const group of ['Comunidade', 'Publicações', 'Administração'])
      expect(
        screen.getByRole('rowheader', { name: new RegExp(`^${group}`) }),
      ).toBeInTheDocument();

    // uma busca só: 68 `getByRole` passam do tempo na máquina carregada
    const cells = within(screen.getByRole('table')).getAllByRole('button');
    const roles = ['Dev', 'Administrador', 'Editor', 'Leitor'];
    expect(
      cells.map((cell) => [
        cell.getAttribute('aria-label'),
        cell.getAttribute('aria-pressed'),
      ]),
    ).toEqual(
      INITIAL.flatMap(([permission, allowed]) =>
        roles.map((role, i) => [
          `${permission}: ${role}`,
          String(Boolean(allowed[i])),
        ]),
      ),
    );
  });

  it('conceder: muda na hora, salva e anuncia', async () => {
    const { user } = await open('admin');
    const { gate, release } = hold();
    const save = vi.mocked(permissionService.change).getMockImplementation()!;
    vi.mocked(permissionService.change).mockImplementation(((
      change: PermissionChange,
    ) => gate.then(() => save(change))) as never);

    await user.click(toggle('Ver métricas: Editor'));
    expect(pressed('Ver métricas: Editor')).toBe(true);
    expect(live()).toBeEmptyDOMElement();
    // Enquanto salva, apertar de novo não manda outro pedido.
    await user.click(toggle('Ver métricas: Editor'));
    expect(permissionService.change).toHaveBeenCalledExactlyOnceWith({
      role: 'editor',
      permission: 'metrics.view',
      allowed: true,
    });

    release();
    await waitFor(() =>
      expect(live()).toHaveTextContent(
        'Ver métricas: Editor, permissão concedida.',
      ),
    );
    expect(pressed('Ver métricas: Editor')).toBe(true);
  });

  it('remover e conceder de novo, pelo teclado', async () => {
    const { user } = await open('admin');
    const button = toggle('Criar publicações e ver rascunhos: Editor');
    button.focus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(live()).toHaveTextContent('Editor, permissão removida.'),
    );
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveFocus();

    await user.keyboard(' ');
    await waitFor(() =>
      expect(live()).toHaveTextContent('Editor, permissão concedida.'),
    );
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Papéis e permissões — travas', () => {
  it('a coluna Dev e a coluna Admin ficam travadas para o admin', async () => {
    const { user } = await open('admin');
    const dev = toggle('Ver métricas: Dev');
    expect(dev).toHaveAttribute('aria-disabled', 'true');
    expect(dev).toHaveAccessibleDescription(DEV_LOCK);
    expect(toggle('Ver métricas: Administrador')).toHaveAccessibleDescription(
      'Só o dev muda as permissões do cargo Administrador.',
    );
    expect(toggle('Ver métricas: Editor')).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );

    // Toque, clique ou Enter mostram o motivo e não chamam o servidor.
    await user.click(dev);
    const row = dev.closest('tr')!.nextElementSibling as HTMLElement;
    expect(row).toHaveTextContent(DEV_LOCK);
    expect(live()).toHaveTextContent(DEV_LOCK);
    expect(permissionService.change).not.toHaveBeenCalled();
    expect(dev).toHaveAttribute('aria-pressed', 'true');
  });

  it('o motivo aparece uma vez só, na linha da última célula apertada', async () => {
    const { user } = await open('dev');
    await user.click(toggle('Ver métricas: Leitor'));
    toggle('Gerenciar permissões: Editor').focus();
    await user.keyboard('{Enter}');
    expect(document.querySelectorAll('.admin-perms__notice')).toHaveLength(1);
    expect(
      toggle('Gerenciar permissões: Editor').closest('tr')!.nextElementSibling,
    ).toHaveClass('admin-perms__notice-row');
  });

  it('o dev muda a coluna Admin', async () => {
    const { user } = await open('dev');
    await user.click(toggle('Ver métricas: Administrador'));
    await waitFor(() =>
      expect(live()).toHaveTextContent(
        'Ver métricas: Administrador, permissão removida.',
      ),
    );
    expect(pressed('Ver métricas: Administrador')).toBe(false);
  });

  it('desligar o que o próprio cargo não tem trava a célula na hora', async () => {
    const { user } = await open('admin', {
      'admin:metrics.view': false,
      'editor:metrics.view': true,
    });
    const button = toggle('Ver métricas: Editor');
    expect(button).not.toHaveAttribute('aria-disabled', 'true');

    await user.click(button);
    await waitFor(() =>
      expect(button).toHaveAttribute('aria-disabled', 'true'),
    );
    expect(button).toHaveAccessibleDescription(CANNOT_GRANT);
    expect(button.closest('tr')!.nextElementSibling).toHaveTextContent(
      CANNOT_GRANT,
    );
    expect(live()).toHaveTextContent(CANNOT_GRANT);

    await user.click(button);
    expect(permissionService.change).toHaveBeenCalledOnce();
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('Papéis e permissões — recusa', () => {
  it('403: volta ao valor anterior, diz o motivo e atualiza sessão e tabela', async () => {
    const { user, auth } = await open('admin');
    vi.mocked(permissionService.change).mockImplementation((() => {
      // Outra pessoa desligou para o admin com esta tela aberta.
      changed['admin:metrics.view'] = false;
      return Promise.reject(refusal(CANNOT_GRANT));
    }) as never);

    const button = toggle('Ver métricas: Editor');
    await user.click(button);
    await waitFor(() => expect(live()).toHaveTextContent(CANNOT_GRANT));
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button.closest('tr')!.nextElementSibling).toHaveTextContent(
      CANNOT_GRANT,
    );
    expect(auth.refreshUser).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(button).toHaveAttribute('aria-disabled', 'true'),
    );
    expect(pressed('Ver métricas: Administrador')).toBe(false);
  });

  it('sem resposta do servidor: volta e pede para tentar de novo', async () => {
    const { user, auth } = await open('admin');
    vi.mocked(permissionService.change).mockRejectedValueOnce(
      Object.assign(new Error('Network Error'), { request: {} }),
    );
    await user.click(toggle('Ver a lista de usuários: Editor'));
    await waitFor(() =>
      expect(live()).toHaveTextContent(
        'Editor, nada mudou. Não foi possível alcançar o servidor.',
      ),
    );
    expect(pressed('Ver a lista de usuários: Editor')).toBe(true);
    expect(auth.refreshUser).not.toHaveBeenCalled();
    expect(permissionService.table).toHaveBeenCalledOnce();

    await user.click(toggle('Ver a lista de usuários: Editor'));
    await waitFor(() =>
      expect(live()).toHaveTextContent('Editor, permissão removida.'),
    );
    expect(document.querySelector('.admin-perms__notice')).toBeNull();
  });

  it('a tabela não carregou: avisa e deixa tentar de novo', async () => {
    changed = {};
    viewer = { role: 'admin', is_banned: false };
    mockAuth('admin');
    vi.mocked(permissionService.table).mockRejectedValueOnce(new Error('x'));
    render(<RolesPermissions />, { wrapper: MemoryRouter });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível carregar as permissões.',
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Tentar de novo' }),
    );
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Papéis e permissões — uma aba por cargo', () => {
  it('mostra quantas permissões valem e um cartão por grupo', async () => {
    const { user } = await open('dev');
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Geral',
      'Dev',
      'Administrador',
      'Editor',
      'Leitor',
    ]);
    await user.click(tab('Editor'));

    const panel = screen.getByRole('tabpanel', { name: 'Editor' });
    expect(
      within(panel).getByRole('heading', { level: 3, name: 'Editor' }),
    ).toBeInTheDocument();
    expect(panel).toHaveTextContent(/7\s*de 17 permissões/);
    expect(
      within(panel)
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual(['Comunidade', 'Publicações', 'Administração']);
    expect(within(panel).getAllByRole('button')).toHaveLength(17);

    await user.click(toggle('Ver métricas: Editor'));
    await waitFor(() => expect(panel).toHaveTextContent(/8\s*de 17/));

    await user.click(tab('Geral'));
    expect(pressed('Ver métricas: Editor')).toBe(true);
  });

  it('célula travada mostra o motivo ao lado', async () => {
    const { user } = await open('admin');
    await user.click(tab('Leitor'));
    const button = toggle('Entrar no Painel: Leitor');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    expect(button.closest('li')).toHaveTextContent(
      'Qualquer pessoa cria uma conta de leitor',
    );
    // Trocar de aba limpa o motivo.
    await user.click(tab('Geral'));
    expect(document.querySelector('.admin-perms__notice')).toBeNull();
  });
});

describe('Papéis e permissões — sem "Entrar no Painel"', () => {
  const NOTE = 'Não vale enquanto “Entrar no Painel” estiver desligada.';
  const PANEL_ONLY: PermissionCode[] = ['users.view', 'bans.request'];

  it('avisa ao lado do que está ligado e não vale', async () => {
    const { user } = await open('dev');
    expect(document.querySelector('.admin-perms__inactive')).toBeNull();

    await user.click(toggle('Entrar no Painel: Editor'));
    await waitFor(() =>
      expect(live()).toHaveTextContent('Editor, permissão removida.'),
    );
    const row = toggle('Ver a lista de usuários: Editor').closest('tr')!;
    expect(row).toHaveTextContent(
      'Não vale para Editor: “Entrar no Painel” está desligada.',
    );
    expect(pressed('Ver a lista de usuários: Editor')).toBe(true);
    expect(
      toggle('Ver a lista de usuários: Editor'),
    ).toHaveAccessibleDescription(NOTE);
    expect(document.querySelectorAll('.admin-perms__inactive')).toHaveLength(
      PANEL_ONLY.length,
    );

    await user.click(tab('Editor'));
    const panel = screen.getByRole('tabpanel', { name: 'Editor' });
    // Só conta o que vale: 7 iniciais, menos o Painel e as duas acima.
    expect(panel).toHaveTextContent(/4\s*de 17 permissões/);
    expect(
      toggle('Solicitar banimento de leitor ou editor: Editor').closest('li'),
    ).toHaveTextContent(NOTE);

    await user.click(toggle('Entrar no Painel: Editor'));
    await waitFor(() => expect(panel).toHaveTextContent(/7\s*de 17/));
    expect(document.querySelector('.admin-perms__inactive')).toBeNull();
  });
});
