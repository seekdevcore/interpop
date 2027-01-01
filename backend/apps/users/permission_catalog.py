"""
A lista de permissões do site, os valores iniciais e as travas (ADR-054).

O banco (`RolePermission`) guarda só o que alguém mudou; o que existe, com que
valor nasce e o que ninguém pode mudar está aqui. Para perguntar "esta pessoa
pode?", use `apps.users.access.user_can`, não este módulo.
"""
from __future__ import annotations

from dataclasses import dataclass

from .models import User

DEV, ADMIN, EDITOR, READER = (
    User.Role.DEV, User.Role.ADMIN, User.Role.EDITOR, User.Role.USER,
)
# Ordem das colunas na tela.
ROLES = (DEV, ADMIN, EDITOR, READER)

EVERYONE = frozenset(ROLES)
STAFF    = frozenset({DEV, ADMIN, EDITOR})
ADMINS   = frozenset({DEV, ADMIN})
ONLY_DEV = frozenset({DEV})

COMMENTS_CREATE        = 'comments.create'
COMMENTS_DELETE_OWN    = 'comments.delete_own'
COMMENTS_DELETE_OTHERS = 'comments.delete_others'
USERS_VIEW             = 'users.view'
USERS_VIEW_EMAIL       = 'users.view_email'
BANS_REQUEST           = 'bans.request'
BANS_REVIEW            = 'bans.review'
BANS_APPLY             = 'bans.apply'
BANS_APPLY_ADMIN       = 'bans.apply_admin'
ARTICLES_CREATE        = 'articles.create'
ARTICLES_MANAGE_OWN    = 'articles.manage_own'
ARTICLES_EDIT_OTHERS   = 'articles.edit_others'
ARTICLES_DELETE_OTHERS = 'articles.delete_others'
ARTICLES_REVIEW        = 'articles.review'
PANEL_ACCESS           = 'panel.access'
METRICS_VIEW           = 'metrics.view'
PERMISSIONS_MANAGE     = 'permissions.manage'


@dataclass(frozen=True)
class Permission:
    label: str
    # Quem a tem enquanto ninguém muda nada. Numa célula travada, é o valor fixo.
    initial: frozenset
    # Só existe dentro do Painel: sem PANEL_ACCESS, não vale.
    needs_panel: bool = False


@dataclass(frozen=True)
class Group:
    key: str
    label: str
    description: str
    permissions: dict[str, Permission]


GROUPS = (
    Group('community', 'Comunidade', 'Comentários, usuários e banimentos.', {
        COMMENTS_CREATE:        Permission('Comentar e curtir', EVERYONE),
        COMMENTS_DELETE_OWN:    Permission('Excluir o próprio comentário', EVERYONE),
        COMMENTS_DELETE_OTHERS: Permission('Excluir comentário de outra pessoa', ADMINS),
        USERS_VIEW:             Permission('Ver a lista de usuários', STAFF, needs_panel=True),
        USERS_VIEW_EMAIL:       Permission('Ver o e-mail dos usuários', ADMINS, needs_panel=True),
        BANS_REQUEST:           Permission('Solicitar banimento de leitor ou editor', STAFF, needs_panel=True),
        BANS_REVIEW:            Permission('Aprovar ou rejeitar pedidos de banimento', ADMINS, needs_panel=True),
        BANS_APPLY:             Permission('Banir e desbanir leitor ou editor', ADMINS, needs_panel=True),
        BANS_APPLY_ADMIN:       Permission('Banir e desbanir admin', ONLY_DEV, needs_panel=True),
    }),
    Group('articles', 'Publicações', 'Criação e edição de matérias.', {
        ARTICLES_CREATE:        Permission('Criar publicações e ver rascunhos', STAFF),
        ARTICLES_MANAGE_OWN:    Permission('Editar e excluir as próprias publicações', STAFF),
        ARTICLES_EDIT_OTHERS:   Permission('Editar publicações de outras pessoas', ADMINS),
        ARTICLES_DELETE_OTHERS: Permission('Excluir publicações de outras pessoas', ADMINS),
        ARTICLES_REVIEW:        Permission('Aprovar alterações e destaques', ADMINS),
    }),
    Group('admin', 'Administração', 'Acesso às telas do Painel.', {
        PANEL_ACCESS:           Permission('Entrar no Painel', STAFF),
        METRICS_VIEW:           Permission('Ver métricas', ADMINS, needs_panel=True),
        PERMISSIONS_MANAGE:     Permission('Gerenciar permissões', ADMINS, needs_panel=True),
    }),
)

PERMISSIONS = {
    code: permission
    for group in GROUPS
    for code, permission in group.permissions.items()
}


def lock_reason(role: str, code: str) -> str | None:
    """Por que ninguém muda esta célula. None = pode mudar.

    Vale na escrita e na leitura (`access.py`): a trava vence o que estiver
    gravado no banco.
    """
    if role == DEV:
        return 'O cargo Dev tem sempre todas as permissões.'
    if code == COMMENTS_DELETE_OWN:
        return 'Toda pessoa pode excluir o próprio comentário.'
    if code == BANS_APPLY_ADMIN:
        return 'Só o dev bane e desbane admin.'
    if code == PERMISSIONS_MANAGE and role != ADMIN:
        return 'Só dev e admin podem gerenciar permissões.'
    if role == READER and code != COMMENTS_CREATE:
        return 'Qualquer pessoa cria uma conta de leitor, por isso este cargo só comenta e curte.'
    return None


def lock_reason_for(actor: User, role: str, code: str) -> str | None:
    """O mesmo, para quem está mudando: a coluna Admin é só do dev."""
    reason = lock_reason(role, code)
    if reason is None and role == ADMIN and not actor.is_dev:
        return 'Só o dev muda as permissões do cargo Administrador.'
    return reason
