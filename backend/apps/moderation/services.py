"""Ban / unban business logic, isolated from views.

Política de integridade transacional (ADR-012):
Todos os services abaixo que escrevem ≥2 rows são decorados com
`@transaction.atomic`. Sem isso, um crash entre a primeira e a
segunda escrita deixava estado inconsistente (ex.: Ban gravado mas
User.is_banned ainda False, ou vice-versa). Item C3 do
Improvement-system.md §11.1.

`approve_ban_request` chama `ban_user` internamente — atomic aninhado
é seguro no Django (usa savepoints automaticamente).
"""
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from apps.users.access import user_can
from apps.users.models import User
from apps.users.permission_catalog import BANS_APPLY, BANS_REVIEW
from .models import Ban, BanRequest


@transaction.atomic
def ban_user(target: User, admin: User, reason: str, trigger_message: str = '') -> Ban:
    """Bane o usuário. Idempotente quanto a histórico: como `Ban.user` é
    OneToOne (1 registro por usuário no banco), re-banir alguém que já
    foi banido e depois desbanido REATIVA o registro existente em vez
    de tentar inserir duplicata (que estouraria UNIQUE constraint).

    Trade-off conhecido: perdemos o histórico individual de cada ciclo
    ban→unban (sobrescrevemos campos). Se quisermos auditoria completa
    de cada ciclo no futuro, a saída é migrar `Ban.user` p/ ForeignKey +
    UniqueConstraint(condition=Q(is_active=True)).
    """
    # Camada 3 (defesa em profundidade, no service): última barreira da
    # hierarquia de ban, mesmo se alguém chamar ban_user fora do serializer.
    # dev imune a todos; admin só banível por dev; só bane quem tem a permissão.
    if not target.can_be_banned_by(admin):
        raise PermissionDenied(
            'Hierarquia de banimento: dev é imune; admin só pode ser banido por um dev.'
        )
    return _apply_ban(target, admin, reason, trigger_message)


def _apply_ban(target: User, admin: User, reason: str, trigger_message: str) -> Ban:
    """Grava o banimento, sem conferir quem pode. Só para os services daqui,
    dentro da transação deles."""
    ban, _created = Ban.objects.update_or_create(
        user=target,
        defaults={
            'banned_by':       admin,
            'reason':          reason,
            'trigger_message': trigger_message,
            'is_active':       True,
            'unbanned_by':     None,
            'unbanned_at':     None,
        },
    )
    User.objects.filter(pk=target.pk).update(is_banned=True)
    return ban


@transaction.atomic
def unban_user(ban: Ban, admin: User) -> Ban:
    # Hierarquia também no unban: um admin comum NÃO desfaz o ban que um dev
    # aplicou sobre um admin (senão a regra "admin só é controlado por dev"
    # seria anulada pelo lado inverso). Mesma regra relacional do ban.
    if not ban.user.can_be_unbanned_by(admin):
        raise PermissionDenied(
            'Hierarquia: apenas um dev pode desbanir um admin.'
        )
    ban.is_active   = False
    ban.unbanned_by = admin
    ban.unbanned_at = timezone.now()
    ban.save(update_fields=['is_active', 'unbanned_by', 'unbanned_at'])
    User.objects.filter(pk=ban.user_id).update(is_banned=False)
    return ban


# ── BanRequest (solicitação de banimento) ─────────────────────────────────

def _check_decision(request_obj: BanRequest, admin: User) -> None:
    """Quem decide precisa da permissão, e ninguém decide o pedido contra si
    (um editor pode ter a permissão e também ser alvo)."""
    if not user_can(admin, BANS_REVIEW):
        raise PermissionDenied('Você não pode decidir pedidos de banimento.')
    if request_obj.target_id == admin.pk:
        raise PermissionDenied('Você não pode decidir um pedido de banimento contra você.')


@transaction.atomic
def approve_ban_request(request_obj: BanRequest, admin: User, decision_note: str = '') -> Ban:
    """Admin aprova solicitação → cria Ban real + marca como APPROVED.

    O efeito (User.is_banned=True) é idêntico ao de um banimento direto, e a
    hierarquia é a mesma. Aprovar tem permissão própria: quem não pode banir
    só não aprova o pedido que ele mesmo fez (ADR-054). Idempotente: se já
    APPROVED, retorna o Ban existente sem duplicar.
    """
    _check_decision(request_obj, admin)
    if request_obj.status == BanRequest.Status.APPROVED:
        # Idempotência — pode ter sido aprovada em race condition
        return Ban.objects.filter(user=request_obj.target, is_active=True).first()

    if request_obj.requested_by_id == admin.pk and not user_can(admin, BANS_APPLY):
        raise PermissionDenied(
            'Você não pode aprovar o próprio pedido sem a permissão de banir. '
            'Outra pessoa precisa aprovar.'
        )
    if not request_obj.target.is_within_reach_of(admin):
        raise PermissionDenied(
            'Hierarquia de banimento: dev é imune; admin só pode ser banido por um dev.'
        )
    ban = _apply_ban(
        request_obj.target, admin, request_obj.reason, request_obj.trigger_message,
    )
    request_obj.status        = BanRequest.Status.APPROVED
    request_obj.decided_by    = admin
    request_obj.decided_at    = timezone.now()
    request_obj.decision_note = decision_note
    request_obj.save(update_fields=['status', 'decided_by', 'decided_at', 'decision_note'])
    return ban


def reject_ban_request(request_obj: BanRequest, admin: User, decision_note: str = '') -> BanRequest:
    """Rejeita → só atualiza status, NÃO cria Ban."""
    _check_decision(request_obj, admin)
    request_obj.status        = BanRequest.Status.REJECTED
    request_obj.decided_by    = admin
    request_obj.decided_at    = timezone.now()
    request_obj.decision_note = decision_note
    request_obj.save(update_fields=['status', 'decided_by', 'decided_at', 'decision_note'])
    return request_obj
