"""Que matérias e que aprovações cada pessoa vê (ADR-054 e ADR-052)."""
from django.db.models import BooleanField, Exists, ExpressionWrapper, OuterRef, Q, QuerySet

from apps.users.access import user_can
from apps.users.permission_catalog import (
    ARTICLES_CREATE,
    ARTICLES_DELETE_OTHERS,
    ARTICLES_EDIT_OTHERS,
    ARTICLES_MANAGE_OWN,
    ARTICLES_REVIEW,
)

from .models import Article, ArticleVersion, FeatureRequest

ARTICLE_CODES = (
    ARTICLES_CREATE, ARTICLES_MANAGE_OWN, ARTICLES_EDIT_OTHERS,
    ARTICLES_DELETE_OTHERS, ARTICLES_REVIEW,
)


def visible_to(user) -> Q:
    """Que matérias esta pessoa vê, na lista e pelo endereço.

    Quem cria publicações enxerga todos os rascunhos — convenção CMS
    (WordPress/Ghost): toda equipe vê o estado editorial. Quem aprova também, para
    decidir o que chegou antes de a matéria sair do ar. Quem só edita as próprias
    vê os seus. Editar e excluir têm permissões próprias (ArticleAccess).
    """
    if user_can(user, ARTICLES_CREATE) or user_can(user, ARTICLES_REVIEW):
        return Q()
    published = Q(status=Article.Status.PUBLISHED)
    if user_can(user, ARTICLES_MANAGE_OWN):
        return published | Q(author=user)
    return published


def _reads_every_approval(user) -> bool:
    return any(user_can(user, code) for code in (
        ARTICLES_CREATE, ARTICLES_EDIT_OTHERS, ARTICLES_REVIEW,
    ))


def reads_approvals(user, article: Article) -> bool:
    """Lê o histórico, as propostas e os pedidos desta matéria?"""
    return _reads_every_approval(user) or (
        article.author_id == user.pk and user_can(user, ARTICLES_MANAGE_OWN))


def with_awaiting(articles: QuerySet, user) -> QuerySet:
    """Anota o que espera decisão em cada matéria, só para quem lê as aprovações."""
    if _reads_every_approval(user):
        scope = Q()
    elif user_can(user, ARTICLES_MANAGE_OWN):
        scope = Q(author=user)
    else:
        return articles
    return articles.annotate(
        awaits_proposal=ExpressionWrapper(awaits_proposal() & scope, BooleanField()),
        awaits_feature=ExpressionWrapper(awaits_feature() & scope, BooleanField()),
    )


def awaits_proposal() -> Q:
    return Q(Exists(ArticleVersion.objects.filter(
        article=OuterRef('pk'), status=ArticleVersion.Status.PENDING)))


def awaits_feature() -> Q:
    return Q(Exists(FeatureRequest.objects.filter(
        FeatureRequest.waiting(), article=OuterRef('pk'))))


def edits_directly(user, article: Article) -> bool:
    own = article.author_id == user.pk
    return user_can(user, ARTICLES_MANAGE_OWN if own else ARTICLES_EDIT_OTHERS)
