"""O que acontece junto com toda gravação de matéria (ADR-052).

Uma regra só para os três caminhos: a API, o admin do Django e a aprovação de uma
proposta. O número da versão, o histórico, a proposta que fica desatualizada e o
pedido de destaque que se resolve entram na mesma transação do texto.
"""
from collections.abc import Callable, Iterable, Mapping

from django.db import transaction
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import APIException, PermissionDenied

from apps.audit.models import AuditLog
from apps.audit.utils import get_client_ip
from apps.users.access import user_can_now
from apps.users.permission_catalog import ARTICLES_REVIEW

from .models import Article, ArticleVersion, FeatureRequest
from .publication import comparable, publication_fields

PUBLISHED = Article.Status.PUBLISHED
VERSIONED_FIELDS = (*ArticleVersion.TEXT_FIELDS, 'cover_image', 'status')


class Conflict(APIException):
    """A situação mudou desde que a pessoa abriu a tela. A frase vai para a tela."""
    status_code = 409
    default_code = 'conflict'
    default_detail = (
        'Esta matéria mudou desde que você a abriu. '
        'Recarregue a página para ver a versão atual.'
    )


def lock(article: Article) -> None:
    """Trava a linha até o fim da transação e relê a matéria, no mesmo passo."""
    try:
        article.refresh_from_db(from_queryset=Article.objects.select_for_update())
    except Article.DoesNotExist:
        raise Http404


def lock_unchanged(article: Article, opened: int | None = None) -> None:
    """Trava, e recusa se alguém gravou desde que a matéria foi lida (ou aberta na
    tela, com `opened`). Sem isto, o último a salvar apagaria o texto do outro."""
    opened = opened or article.version
    lock(article)
    if article.version != opened:
        raise Conflict


def lock_to_decide(request, asked: ArticleVersion | FeatureRequest) -> Article:
    """Trava a matéria e, já com a vez, relê o pedido e quem vai decidir."""
    article = asked.article
    lock(article)
    asked.refresh_from_db()
    if not user_can_now(request.user, ARTICLES_REVIEW):
        raise PermissionDenied
    return article


def differs(before: Article, changes: Mapping, fields: Iterable[str]) -> bool:
    """Alguma mudança de verdade? Vazio e nulo são o mesmo, e a quebra de linha
    que o navegador troca não conta."""
    return any(
        (comparable(changes[field]) or None) != (comparable(getattr(before, field)) or None)
        for field in fields if field in changes
    )


def _changes_photos(before: Article, changes: Mapping) -> bool:
    removed = changes.get('removed_photos')
    return bool(
        changes.get('new_photos')
        or removed and before.photos.filter(pk__in=removed).exists()
    )


@transaction.atomic
def save_article(
    request, before: Article | None, changes: Mapping,
    write: Callable[[dict], Article], proposal: ArticleVersion | None = None,
) -> Article:
    """Grava a mudança e tudo que depende dela.

    `before` é a matéria como está no banco (None ao criar), já travada; `changes`,
    os campos que vão mudar; `write` recebe os campos a gravar junto, grava e
    devolve a matéria. `before` só é lido antes de `write`, então pode ser o mesmo
    objeto que ela altera. `proposal` é a proposta que está sendo aprovada: ela já é
    a linha do histórico.
    """
    was_on_air = before is not None and before.status == PUBLISHED
    was_featured = before is not None and before.is_featured
    base_version = before.version if before else 1
    status = changes.get('status', before.status if before else Article.Status.DRAFT)
    on_air = status == PUBLISHED
    changed = before is not None and (
        differs(before, changes, VERSIONED_FIELDS) or _changes_photos(before, changes))
    new_text = not was_on_air or differs(before, changes, ArticleVersion.TEXT_FIELDS)

    fields = publication_fields(before, changes)
    if changed:
        fields['version'] = base_version + 1
    if was_on_air and not on_air:
        # Senão, tirar do ar e republicar tomaria o lugar de outra sem pedir.
        fields['is_featured'] = False

    article = write(fields)

    if proposal is None:
        if changed:
            _outdate_proposal(request, article)
        if on_air and new_text:
            ArticleVersion.objects.create(
                article=article, base_version=base_version, author=request.user,
                status=ArticleVersion.Status.APPLIED, **version_texts(article),
            )
    if article.is_featured != was_featured:
        _record_mark(request, article)
    return article


def version_texts(source: Article | ArticleVersion) -> dict:
    return {field: getattr(source, field) for field in ArticleVersion.TEXT_FIELDS}


def settle(asked: ArticleVersion | FeatureRequest, status: str, by=None, at=None) -> None:
    """Fecha uma proposta ou um pedido."""
    asked.status, asked.decided_by, asked.decided_at = status, by, at or timezone.now()
    asked.save()


def _outdate_proposal(request, article: Article) -> None:
    proposal = article.versions.filter(status=ArticleVersion.Status.PENDING).first()
    if proposal:
        settle(proposal, ArticleVersion.Status.OUTDATED)
        record(request, 'article_proposal.outdate', article, proposal=proposal)


def expire(asked: FeatureRequest) -> None:
    """Grava o que a leitura já dizia. Sem isto, a restrição de um pendente por
    matéria barraria o pedido novo."""
    settle(asked, FeatureRequest.Status.EXPIRED, at=asked.expires_at)


def _record_mark(request, article: Article) -> None:
    if not article.is_featured:
        return record(request, 'article.unfeature', article)
    asked = article.feature_requests.filter(status=FeatureRequest.Status.PENDING).first()
    if asked and asked.current_status == FeatureRequest.Status.PENDING:
        # Marcar direto responde ao pedido: a fila não mostra o que já aconteceu.
        settle(asked, FeatureRequest.Status.APPROVED, by=request.user)
        return record(request, 'feature_request.approve', article, feature_request=asked)
    if asked:
        expire(asked)
    record(request, 'article.feature', article)


def record(request, action: str, article: Article, **asked) -> None:
    """Registra a ação na auditoria. Faz parte da regra: se falhar, a ação é
    desfeita. Cita a matéria e os números, nunca o nome, o e-mail ou o motivo."""
    AuditLog.objects.create(
        actor=request.user,
        action=action,
        target_repr=article.title[:300],
        request_path=request.path[:500],
        request_method=request.method,
        response_status=200,
        ip_address=get_client_ip(request),
        user_agent=request.META.get('HTTP_USER_AGENT', '')[:500],
        metadata={
            'article': str(article.pk), 'version': article.version,
            **{kind: str(row.pk) for kind, row in asked.items()},
        },
    )
