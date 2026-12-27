"""
Tasks Celery do app moderation.

notify_admins_on_new_ban_request: signal post_save de BanRequest
PENDING delega pra cá. Antes era send_mail síncrono no request thread
do redator — atrasava o submit. Agora retorna instantâneo, email vai
em background.
"""
from __future__ import annotations

import logging

from celery import shared_task
from django.conf import settings
from django.core.mail import send_mass_mail

logger = logging.getLogger(__name__)


@shared_task(
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_backoff_max=300,
    max_retries=3,
)
def notify_admins_on_new_ban_request(self, ban_request_id: str) -> None:
    """Carrega BanRequest pelo ID e envia 1 email pra cada pessoa que decide.

    Carrega via DB porque o signal pode disparar antes da transação
    commitar — recarregar dentro da task garante estado consistente."""
    from apps.users.access import roles_that_can, user_can
    from apps.users.models import User
    from apps.users.permission_catalog import BANS_REVIEW, USERS_VIEW_EMAIL
    from apps.moderation.models import BanRequest

    try:
        request_obj = BanRequest.objects.select_related('target', 'requested_by').get(
            pk=ban_request_id,
        )
    except BanRequest.DoesNotExist:
        logger.warning('BanRequest %s not found — likely rejected before task ran', ban_request_id)
        return

    # Quem pode decidir o pedido (ADR-054), o dev sempre. Conta suspensa não
    # entra no Painel, e o alvo não é avisado do pedido contra si.
    reviewers = list(
        User.objects.filter(
            role__in=roles_that_can(BANS_REVIEW), is_active=True, is_banned=False,
        ).exclude(pk=request_obj.target_id)
    )
    if not reviewers:
        logger.info('No one to notify of BanRequest %s', ban_request_id)
        return

    requester = (
        request_obj.requested_by.full_name if request_obj.requested_by else 'Sistema'
    )
    target = request_obj.target.full_name if request_obj.target else 'usuário'
    target_with_email = (
        f'{target} ({request_obj.target.email if request_obj.target else "—"})'
    )
    site_url = getattr(settings, 'SITE_URL', 'http://localhost:5173')

    subject = f'[Interpop] Nova solicitação de banimento — {target}'

    def body_for(reviewer):
        # O aviso não entrega o que a pessoa não vê no Painel.
        who = target_with_email if user_can(reviewer, USERS_VIEW_EMAIL) else target
        return (
            f'Uma nova solicitação de banimento foi criada e aguarda decisão.\n\n'
            f'Solicitada por: {requester}\n'
            f'Alvo:           {who}\n\n'
            f'Motivo:\n{request_obj.reason}\n\n'
            + (
                f'Mensagem que originou:\n{request_obj.trigger_message}\n\n'
                if request_obj.trigger_message else ''
            )
            + f'Revisar em: {site_url}/admin (aba Solicitações)\n'
        )

    from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@interpop.com')
    # Uma mensagem por pessoa: juntas no "Para", cada uma veria o e-mail das outras.
    send_mass_mail(
        [(subject, body_for(r), from_email, [r.email]) for r in reviewers],
        fail_silently=False,  # task captura e retenta
    )
    logger.info(
        'Notified %d reviewer(s) of BanRequest %s', len(reviewers), ban_request_id,
    )
