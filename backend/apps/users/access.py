"""
"Esta pessoa pode fazer isto?" — a única resposta do backend (ADR-054).

Views, services e tarefas perguntam por `user_can`. Não confira `user.role`
nem `user.is_admin` para liberar acesso: o cargo só diz a hierarquia (quem
pode banir quem); o que cada cargo pode é editável pelo site.
"""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar

from django.db import transaction
from rest_framework.exceptions import PermissionDenied

from apps.audit.models import AuditLog
from apps.audit.utils import get_client_ip

from .models import RolePermission, User
from .permission_catalog import (
    PANEL_ACCESS,
    PERMISSIONS,
    ROLES,
    lock_reason,
    lock_reason_for,
)

CHANGE_ACTION = 'role_permission.change'

# O que foi lido da tabela nesta requisição. None = fora de uma requisição
# (Celery, shell): cada pergunta lê o banco. Não vira cache entre requisições,
# para a mudança valer na hora em todos os processos do servidor.
_request_memo: ContextVar[dict | None] = ContextVar('role_permissions', default=None)


@contextmanager
def one_read_per_request():
    token = _request_memo.set({})
    try:
        yield
    finally:
        _request_memo.reset(token)


def _changed() -> dict[tuple[str, str], bool]:
    """O que já foi mudado pelo site: {(cargo, permissão): valor}."""
    memo = _request_memo.get()
    if memo is not None and 'changed' in memo:
        return memo['changed']
    changed = {
        (role, code): allowed
        for role, code, allowed in RolePermission.objects.values_list(
            'role', 'permission', 'allowed',
        )
    }
    if memo is not None:
        memo['changed'] = changed
    return changed


def _forget() -> None:
    memo = _request_memo.get()
    if memo is not None:
        memo.clear()


def cell_value(role: str, code: str) -> bool:
    """O valor da célula, como a tela mostra. A trava vence o banco."""
    initial = role in PERMISSIONS[code].initial
    if lock_reason(role, code):
        return initial
    return _changed().get((role, code), initial)


def role_can(role: str, code: str) -> bool:
    permission = PERMISSIONS.get(code)
    if permission is None or role not in ROLES:
        return False
    if permission.needs_panel and not cell_value(role, PANEL_ACCESS):
        return False
    return cell_value(role, code)


def user_can(user, code: str) -> bool:
    """Conta suspensa não pode nada, seja qual for o cargo. Permissão
    desconhecida é negada, até para o dev."""
    if user is None or not user.is_authenticated or user.is_banned:
        return False
    return role_can(user.role, code)


def user_can_now(user, code: str) -> bool:
    """O mesmo, com a conta e as permissões lidas de novo. Para a decisão que
    esperou a vez numa trava: nesse meio tempo a pessoa pode ter perdido o cargo."""
    _forget()
    return user_can(User.objects.filter(pk=user.pk, is_active=True).first(), code)


def roles_that_can(code: str) -> list[str]:
    return [role for role in ROLES if role_can(role, code)]


def _grant_refusal(actor: User, code: str) -> str | None:
    """Ninguém concede o que não tem: senão o admin daria a outro cargo, e a
    uma segunda conta sua, o que o dev desligou para ele."""
    if user_can(actor, code):
        return None
    return 'Seu cargo não tem esta permissão, por isso você não pode concedê-la.'


def why_locked(actor: User, role: str, code: str) -> str | None:
    """Por que esta pessoa não muda esta célula agora. None = pode mudar."""
    reason = lock_reason_for(actor, role, code)
    if reason is None and not cell_value(role, code):
        reason = _grant_refusal(actor, code)
    return reason


@transaction.atomic
def change_permission(request, role: str, code: str, allowed: bool) -> None:
    """Muda uma célula e registra quem mudou, na mesma transação.

    Se a auditoria falhar, a mudança é desfeita: ao contrário do middleware,
    aqui o registro faz parte da regra. Pedir o valor que já vale não grava.
    """
    reason = lock_reason_for(request.user, role, code)
    if reason:
        raise PermissionDenied(reason)

    initial = role in PERMISSIONS[code].initial
    # `select_for_update`: duas pessoas mudando a mesma célula não podem
    # registrar o mesmo "antes".
    row = RolePermission.objects.select_for_update().filter(
        role=role, permission=code,
    ).first()
    if row is None:
        if allowed == initial:
            return
        row, _ = RolePermission.objects.select_for_update().get_or_create(
            role=role, permission=code, defaults={'allowed': initial},
        )
    before = row.allowed
    if before == allowed:
        return
    # Depois do bloqueio da linha, para valer sobre o valor de agora.
    refusal = _grant_refusal(request.user, code) if allowed else None
    if refusal:
        raise PermissionDenied(refusal)

    row.allowed = allowed
    row.save(update_fields=['allowed', 'updated_at'])
    AuditLog.objects.create(
        actor=request.user,
        action=CHANGE_ACTION,
        target_repr=f'{PERMISSIONS[code].label}: {User.Role(role).label}',
        request_path=request.path[:500],
        request_method=request.method,
        response_status=200,
        ip_address=get_client_ip(request),
        user_agent=request.META.get('HTTP_USER_AGENT', '')[:500],
        metadata={'role': role, 'permission': code, 'before': before, 'after': allowed},
    )
    _forget()
