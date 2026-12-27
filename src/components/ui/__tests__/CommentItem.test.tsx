/**
 * Testes de feedback de erro em CommentItem.
 *
 * Regressão: curtir / responder / excluir engoliam o erro num catch vazio —
 * o usuário clicava e nada acontecia, sem nenhuma pista do porquê. Agora cada
 * falha popula uma região role="alert" visível.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { CommentItem } from '../CommentItem';
import type { ApiComment } from '@/services/commentService';
import type { PermissionCode } from '@/services/permissionService';
import { useAuth } from '@/contexts/AuthContext';
import { fakeAuth } from '@/test/auth';
import commentService from '@/services/commentService';

vi.mock('@/services/commentService', () => ({
  default: {
    list: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    toggleLike: vi.fn(),
  },
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));

const enter = (permissions: PermissionCode[], id = 'reader-1') =>
  vi
    .mocked(useAuth)
    .mockReturnValue(
      fakeAuth({ user: { id, full_name: 'Leitor' }, permissions }),
    );

function makeComment(): ApiComment {
  return {
    id: 'c1',
    author: {
      id: 'author-1',
      full_name: 'Autor',
      avatar: null,
      avatar_initial: 'A',
    },
    content: 'comentário de teste',
    parent_id: null,
    created_at: '2026-05-28T00:00:00Z',
    likes_count: 0,
    is_liked: false,
    replies_count: 0,
    replies: [],
  };
}

const noop = () => {};

function renderItem() {
  return render(
    <ul>
      <CommentItem
        comment={makeComment()}
        articleSlug="artigo-teste"
        onDelete={noop}
        onReplyAdded={noop}
        onLikeToggled={noop}
      />
    </ul>,
  );
}

describe('CommentItem — feedback de erro', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    enter(['comments.create', 'comments.delete_own']);
  });

  it('mostra alerta quando curtir falha', async () => {
    vi.mocked(commentService.toggleLike).mockRejectedValueOnce(
      new Error('boom'),
    );

    renderItem();
    fireEvent.click(screen.getByRole('button', { name: /curtir coment/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /não foi possível registrar a curtida/i,
    );
  });

  it('mostra alerta quando enviar resposta falha', async () => {
    // Objeto vazio (sem response/message) → extractApiError cai no fallback.
    vi.mocked(commentService.add).mockRejectedValueOnce({});

    renderItem();
    // Botão "Responder" que abre o form (tem aria-expanded).
    fireEvent.click(
      screen.getByRole('button', { name: /responder/i, expanded: false }),
    );
    fireEvent.change(screen.getByLabelText(/escrever resposta/i), {
      target: { value: 'minha resposta' },
    });
    // Há 2 botões "Responder" (toggle + submit). O submit é o último no DOM.
    const replyButtons = screen.getAllByRole('button', {
      name: /^responder$/i,
    });
    fireEvent.click(replyButtons[replyButtons.length - 1]);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /não foi possível enviar a resposta/i,
    );
  });

  it('não mostra alerta no estado inicial', () => {
    renderItem();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('limpa o alerta quando uma nova curtida tem sucesso', async () => {
    vi.mocked(commentService.toggleLike)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({
        data: { liked: true, likes_count: 1 },
      } as Awaited<ReturnType<typeof commentService.toggleLike>>);

    renderItem();
    const likeBtn = screen.getByRole('button', { name: /curtir coment/i });

    fireEvent.click(likeBtn);
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    fireEvent.click(likeBtn);
    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    );
  });
});

describe('CommentItem — permissões', () => {
  const like = () => screen.getByRole('button', { name: 'Curtir comentário' });
  const reply = () => screen.queryByRole('button', { name: 'Responder' });
  const remove = () =>
    screen.queryByRole('button', { name: 'Excluir comentário' });

  it('"Comentar e curtir" libera curtir e responder', () => {
    enter(['comments.create']);
    renderItem();
    expect(like()).toBeEnabled();
    expect(reply()).toBeInTheDocument();
  });

  it('sem ela, a pessoa lê mas não curte nem responde', () => {
    enter(['comments.delete_own']);
    renderItem();
    expect(like()).toBeDisabled();
    expect(reply()).toBeNull();
  });

  it('comentário de outra pessoa: só com a permissão dela', () => {
    enter(['comments.delete_own']);
    const { unmount } = renderItem();
    expect(remove()).toBeNull();
    unmount();

    enter(['comments.delete_others']);
    renderItem();
    expect(remove()).toBeInTheDocument();
  });

  it('o próprio comentário: "Excluir o próprio comentário"', () => {
    enter(['comments.delete_own'], 'author-1');
    const { unmount } = renderItem();
    expect(remove()).toBeInTheDocument();
    unmount();

    // Conta suspensa: a lista vem vazia, e o servidor recusaria.
    enter([], 'author-1');
    renderItem();
    expect(remove()).toBeNull();
  });
});
