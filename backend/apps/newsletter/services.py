"""
Montagem e envio dos e-mails da newsletter, a partir dos templates em
`apps/newsletter/templates/newsletter/emails/`.

São dois e-mails: as boas-vindas, na inscrição, e o resumo da semana. Publicar
uma matéria não manda nada. Quem dispara o resumo é o Celery beat, pela tarefa
`send_weekly_digest`, no dia e na hora de `NEWSLETTER_DIGEST_*` (settings).

Toda mensagem vai em **multipart/alternative** (HTML e texto): filtro de spam
penaliza e-mail só com HTML.

Decisões do resumo (janela, repetição, horário): ADR-059.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta
from smtplib import SMTPRecipientsRefused, SMTPResponseException
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.mail import EmailMultiAlternatives, get_connection
from django.db.models import Q, QuerySet
from django.template.loader import render_to_string

from apps.articles.models import Article

from .models import NewsletterSubscriber

logger = logging.getLogger(__name__)


def _site_url() -> str:
    return getattr(settings, 'SITE_URL', 'http://localhost:5173')


def _from_email() -> str:
    return getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@interpop.com')


def _unsubscribe_url(subscriber: NewsletterSubscriber) -> str:
    return f"{_site_url()}/newsletter/cancelar/{subscriber.unsubscribe_token}"


def send_welcome(subscriber: NewsletterSubscriber) -> bool:
    """Send the welcome / confirmation email to a single subscriber.

    Returns True on success. Exceções (SMTP, template, qualquer) PROPAGAM
    para o caller — que é o wrapper Celery `send_welcome_email` em
    `tasks.py` com `autoretry_for=(Exception,)` + `max_retries=3` +
    backoff. Falhas SMTP transientes ganham até 3 tentativas; falhas
    permanentes vão pro DLQ + Sentry.

    Fix BUG-2 (CONCERNS / F-40 CA12): antes esta função tinha
    `try/except Exception: return False` que silenciosamente matava
    o `autoretry_for` do Celery — falhas SMTP nunca davam retry e
    subscriber nunca recebia welcome (e ninguém sabia). O view sempre
    chamou esta função via `.delay()` (async, ver `views.py:22`), então
    NUNCA quebrou o fluxo de subscribe do usuário — o argumento original
    do swallow ("não quebrar subscribe público") era falso/historic.
    """
    ctx = {
        'site_url':        _site_url(),
        'unsubscribe_url': _unsubscribe_url(subscriber),
    }
    html = render_to_string('newsletter/emails/welcome.html', ctx)
    text = render_to_string('newsletter/emails/welcome.txt',  ctx)
    msg = EmailMultiAlternatives(
        subject='Bem-vindo(a) ao Interpop',
        body=text,
        from_email=_from_email(),
        to=[subscriber.email],
    )
    msg.attach_alternative(html, 'text/html')
    msg.send(fail_silently=False)
    return True


# ── Resumo da semana ─────────────────────────────────────────────────────────


def digest_window(now: datetime) -> tuple[datetime, datetime]:
    """A última janela de sete dias já fechada: `[início, fim)`.

    O fim é o dia e a hora do agendamento, e não o instante em que a tarefa
    roda. Assim um atraso não repete nem perde matéria.
    """
    local = now.astimezone(ZoneInfo(settings.CELERY_TIMEZONE))
    days_back = (local.isoweekday() - settings.NEWSLETTER_DIGEST_WEEKDAY) % 7
    end = (local - timedelta(days=days_back)).replace(
        hour=settings.NEWSLETTER_DIGEST_HOUR, minute=0, second=0, microsecond=0,
    )
    if end > local:
        end -= timedelta(days=7)
    return end - timedelta(days=7), end


def digest_articles(start: datetime, end: datetime) -> QuerySet[Article]:
    """Matérias no ar publicadas na janela, da mais recente para a mais antiga."""
    return (
        Article.objects
        .filter(
            status=Article.Status.PUBLISHED,
            published_at__gte=start,
            published_at__lt=end,
        )
        .select_related('author', 'category')
        .order_by('-published_at', '-created_at')
    )


def _digest_subject(articles: list[Article]) -> str:
    # O split tira quebra de linha do título; o Django recusa assunto com ela.
    title = ' '.join(articles[0].title.split())
    others = len(articles) - 1
    if not others:
        return title
    return f"{title} e mais {others} {'análise' if others == 1 else 'análises'}"


def build_digest(
    subscriber: NewsletterSubscriber, articles: list[Article],
) -> EmailMultiAlternatives:
    site_url = _site_url()
    ctx = {
        'site_url':        site_url,
        'unsubscribe_url': _unsubscribe_url(subscriber),
        'items': [
            {
                'article': article,
                'url': f'{site_url}/noticia/{article.slug}',
                # BUG-1: `cover_image.url` é relativo (`/media/...`), e cliente
                # de e-mail não resolve endereço relativo.
                'cover_url': (
                    f'{site_url}{article.cover_image.url}'
                    if article.cover_image else None
                ),
            }
            for article in articles
        ],
    }
    message = EmailMultiAlternatives(
        subject=_digest_subject(articles),
        body=render_to_string('newsletter/emails/weekly_digest.txt', ctx),
        from_email=_from_email(),
        to=[subscriber.email],
    )
    message.attach_alternative(
        render_to_string('newsletter/emails/weekly_digest.html', ctx), 'text/html',
    )
    return message


def pending_subscribers(window_end: datetime) -> QuerySet[NewsletterSubscriber]:
    """Inscritos ativos que ainda não receberam a edição fechada em `window_end`."""
    return NewsletterSubscriber.objects.filter(
        Q(last_edition_end__isnull=True) | Q(last_edition_end__lt=window_end),
        is_active=True,
    )


def send_digest(subscriber: NewsletterSubscriber, window_end: datetime) -> bool:
    """Manda a edição a uma pessoa, no máximo uma vez. Devolve se mandou.

    A ordem é o que impede a repetição: tudo que pode falhar sem risco vem
    primeiro (montar o e-mail, abrir a conexão), depois a edição é marcada como
    enviada no banco, e só então o e-mail sai. A marca é um UPDATE condicional:
    de duas tarefas iguais ao mesmo tempo, só uma altera a linha. A condição
    inclui `is_active`, então quem cancelou até ali não recebe.
    """
    articles = list(digest_articles(window_end - timedelta(days=7), window_end))
    if not articles:
        return False
    message = build_digest(subscriber, articles)

    with get_connection() as connection:
        message.connection = connection
        mine = pending_subscribers(window_end).filter(pk=subscriber.pk)
        if not mine.update(last_edition_end=window_end):
            return False
        try:
            message.send()
        except (SMTPResponseException, SMTPRecipientsRefused):
            # O servidor respondeu que não aceitou: nada saiu. Desfaz a marca
            # para a tarefa poder tentar de novo.
            NewsletterSubscriber.objects.filter(
                pk=subscriber.pk, last_edition_end=window_end,
            ).update(last_edition_end=subscriber.last_edition_end)
            raise
        except Exception:
            # A conexão caiu sem resposta: o e-mail pode ter saído. A marca
            # fica, porque perder uma edição é melhor que receber duas.
            logger.exception(
                'Newsletter: envio sem resposta para o inscrito %s; não será repetido',
                subscriber.pk,
            )
            return False
    return True
