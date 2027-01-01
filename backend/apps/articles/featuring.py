"""Pedido de destaque na home (ADR-052, itens 21 a 27).

Aprovar é marcar o destaque: quem fecha o pedido é `save_article`, que faz o mesmo
quando a marca vem direto do editor ou do admin.
"""
from django.db import transaction
from rest_framework.exceptions import PermissionDenied

from apps.users.access import user_can
from apps.users.permission_catalog import ARTICLES_MANAGE_OWN, ARTICLES_REVIEW

from .approval_serializers import OptionalRejectionSerializer
from .models import Article, FeatureRequest
from .saving import (
    PUBLISHED, Conflict, expire, lock, lock_to_decide, record, save_article, settle,
)
from .tasks import notify_reviewers_of_feature_request

Status = FeatureRequest.Status

ALREADY_FEATURED = 'Esta matéria já é o destaque da home.'
OFF_THE_AIR = 'Só matéria no ar pode ser destaque.'
CLOSED = {Status.EXPIRED: 'Este pedido venceu. Quem pediu pode enviar outro.'}


def _lock_to_ask(request, article: Article) -> FeatureRequest | None:
    """Trava a matéria e devolve o pedido que ainda consta como pendente."""
    lock(article)
    if user_can(request.user, ARTICLES_REVIEW):
        raise PermissionDenied('Você pode marcar o destaque direto, sem pedido.')
    if article.author_id != request.user.pk or not user_can(request.user, ARTICLES_MANAGE_OWN):
        raise PermissionDenied('Só quem assina a matéria pede o destaque dela.')
    return article.feature_requests.filter(status=Status.PENDING).first()


@transaction.atomic
def ask(request, article: Article) -> FeatureRequest:
    previous = _lock_to_ask(request, article)
    if article.status != PUBLISHED:
        raise Conflict(OFF_THE_AIR)
    if article.is_featured:
        raise Conflict(ALREADY_FEATURED)
    if previous and previous.current_status == Status.PENDING:
        raise Conflict('Esta matéria já tem um pedido de destaque em análise.')
    if previous:
        expire(previous)
    asked = FeatureRequest.objects.create(article=article, requested_by=request.user)
    record(request, 'feature_request.submit', article, feature_request=asked)
    transaction.on_commit(
        lambda: notify_reviewers_of_feature_request.delay(str(asked.pk)), robust=True)
    return asked


@transaction.atomic
def cancel(request, article: Article) -> None:
    asked = _lock_to_ask(request, article)
    if asked is None or asked.current_status != Status.PENDING:
        raise Conflict('Esta matéria não tem pedido de destaque em análise.')
    settle(asked, Status.CANCELLED)
    record(request, 'feature_request.cancel', article, feature_request=asked)


def _lock_to_decide(request, asked: FeatureRequest) -> Article:
    article = lock_to_decide(request, asked)
    if asked.current_status != Status.PENDING:
        raise Conflict(CLOSED.get(asked.current_status, 'Este pedido já foi decidido.'))
    return article


@transaction.atomic
def approve(request, asked: FeatureRequest) -> None:
    article = _lock_to_decide(request, asked)
    if article.status != PUBLISHED:
        raise Conflict(OFF_THE_AIR)
    if article.is_featured:
        raise Conflict(ALREADY_FEATURED)

    def write(fields):
        for field, value in {'is_featured': True, **fields}.items():
            setattr(article, field, value)
        article.save()
        return article

    save_article(request, article, {'is_featured': True}, write)
    asked.refresh_from_db()


@transaction.atomic
def reject(request, asked: FeatureRequest) -> None:
    article = _lock_to_decide(request, asked)
    form = OptionalRejectionSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    asked.decline_reason = form.validated_data['reason']
    settle(asked, Status.REJECTED, by=request.user)
    record(request, 'feature_request.reject', article, feature_request=asked)
