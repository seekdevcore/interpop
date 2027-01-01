"""
Tasks Celery do app newsletter.

- `send_weekly_digest`: uma vez por semana, pelo beat. Acha as matérias da
  janela e põe na fila um envio por inscrito.
- `send_digest_email`: o envio do resumo a uma pessoa.
- `send_welcome_email`: as boas-vindas, na inscrição.

O envio é dividido por pessoa porque o Celery corta a tarefa aos 300 s e refaz
a que não terminou: uma tarefa só, com a lista inteira, recomeçaria do zero.
"""
from __future__ import annotations

import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(autoretry_for=(Exception,), retry_backoff=60, max_retries=5)
def send_weekly_digest() -> None:
    """Põe na fila o resumo da última semana fechada.

    Pode rodar de novo sem repetir envio: a edição com `queued_at` preenchido
    já foi toda para a fila, e a que está sem ele continua de onde parou.
    """
    from apps.newsletter import services
    from apps.newsletter.models import NewsletterEdition

    start, end = services.digest_window(timezone.now())
    if not services.digest_articles(start, end).exists():
        logger.info('Newsletter: nenhuma matéria até %s, nada a enviar', end)
        return

    edition, _ = NewsletterEdition.objects.get_or_create(window_end=end)
    if edition.queued_at:
        logger.info('Newsletter: a edição de %s já foi para a fila', end)
        return

    queued = 0
    subscriber_ids = services.pending_subscribers(end).order_by('pk').values_list('pk', flat=True)
    for subscriber_id in subscriber_ids:
        send_digest_email.delay(subscriber_id=subscriber_id, edition_id=edition.pk)
        queued += 1

    edition.queued_at = timezone.now()
    edition.save(update_fields=['queued_at'])
    logger.info('Newsletter: edição de %s com %d envios na fila', end, queued)


# As tentativas se espalham por cerca de meia hora (1, 2, 4, 8 e 16 min, com
# sorteio dentro de cada intervalo): cobre uma queda curta do servidor de e-mail.
@shared_task(autoretry_for=(Exception,), retry_backoff=60, retry_backoff_max=1800, max_retries=5)
def send_digest_email(subscriber_id: int, edition_id: int) -> None:
    """Manda uma edição a uma pessoa. Quem cancelou ou já recebeu fica de fora."""
    from apps.newsletter import services
    from apps.newsletter.models import NewsletterEdition, NewsletterSubscriber

    edition = NewsletterEdition.objects.get(pk=edition_id)
    subscriber = NewsletterSubscriber.objects.filter(pk=subscriber_id).first()
    if subscriber is None:
        logger.warning('Newsletter: inscrito %s não existe mais', subscriber_id)
        return
    services.send_digest(subscriber, edition.window_end)


@shared_task(
    bind=True,
    autoretry_for=(Exception,),
    retry_backoff=True,
    retry_backoff_max=300,
    max_retries=3,
)
def send_welcome_email(self, subscriber_id: str) -> None:
    """Envia welcome email pra novo subscriber. Carrega via DB pelo ID
    pra obter token de unsubscribe + nome no template (service espera
    o objeto NewsletterSubscriber inteiro, não só o email)."""
    from apps.newsletter.models import NewsletterSubscriber
    from apps.newsletter.services import send_welcome as send_welcome_sync

    try:
        subscriber = NewsletterSubscriber.objects.get(pk=subscriber_id)
    except NewsletterSubscriber.DoesNotExist:
        logger.warning('Subscriber %s not found — likely unsubscribed', subscriber_id)
        return

    send_welcome_sync(subscriber)
    logger.info('Welcome email enqueued to %s', subscriber.email)
