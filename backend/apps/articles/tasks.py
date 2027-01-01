"""E-mail a quem decide as aprovações editoriais (ADR-052, item 31)."""
from __future__ import annotations

from celery import shared_task
from django.conf import settings
from django.core.mail import send_mass_mail

from apps.users.access import roles_that_can
from apps.users.models import User
from apps.users.permission_catalog import ARTICLES_REVIEW

from .models import ArticleVersion, FeatureRequest

RETRY = {
    'autoretry_for': (Exception,), 'retry_backoff': True, 'retry_backoff_max': 300,
    'max_retries': 3,
}


@shared_task(**RETRY)
def notify_reviewers_of_proposal(proposal_id: str) -> None:
    proposal = ArticleVersion.objects.select_related('article', 'author').filter(
        pk=proposal_id, status=ArticleVersion.Status.PENDING).first()
    if proposal:
        _notify(proposal.article, proposal.author, 'Alteração para aprovar',
                'propôs uma alteração na matéria')


@shared_task(**RETRY)
def notify_reviewers_of_feature_request(request_id: str) -> None:
    asked = FeatureRequest.objects.select_related('article', 'requested_by').filter(
        FeatureRequest.waiting(), pk=request_id).first()
    if asked:
        _notify(asked.article, asked.requested_by, 'Pedido de destaque',
                'pediu o destaque da home para a matéria')


def _notify(article, sender, subject: str, did: str) -> None:
    """Uma mensagem por pessoa: juntas no "Para", cada uma veria o e-mail das
    outras. O texto proposto não vai: só o Painel confere quem pode ler."""
    reviewers = User.objects.filter(
        role__in=roles_that_can(ARTICLES_REVIEW), is_active=True, is_banned=False,
    )
    if sender:
        reviewers = reviewers.exclude(pk=sender.pk)
    # O assunto não aceita quebra de linha, e o título antigo pode ter uma.
    title = ' '.join(article.title.split())
    body = (
        f'{sender.full_name if sender else "Alguém da equipe"} {did} "{title}".\n\n'
        f'Para decidir, abra o Painel: {settings.SITE_URL}/admin/publicacoes\n'
    )
    send_mass_mail(
        [
            (f'[Interpop] {subject}: {title}', body, settings.DEFAULT_FROM_EMAIL, [email])
            for email in reviewers.values_list('email', flat=True)
        ],
        fail_silently=False,  # a task tenta de novo
    )
