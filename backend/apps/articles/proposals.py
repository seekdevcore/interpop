"""Proposta de alteração em matéria de outra pessoa (ADR-052, itens 15 a 20)."""
from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.users.access import user_can
from apps.users.permission_catalog import ARTICLES_CREATE

from .access import edits_directly
from .approval_serializers import ProposalSerializer, RejectionSerializer
from .models import Article, ArticleVersion
from .saving import (
    PUBLISHED, Conflict, lock, lock_to_decide, record, save_article, settle, version_texts,
)
from .serializers import api_errors
from .tasks import notify_reviewers_of_proposal
from .validation import article_errors

Status = ArticleVersion.Status

CLOSED = {
    Status.OUTDATED: 'A matéria mudou depois que esta proposta foi enviada. '
                     'Ela não pode mais ser decidida.',
}


@transaction.atomic
def submit(request, article: Article) -> ArticleVersion:
    lock(article)
    if edits_directly(request.user, article):
        raise PermissionDenied('Você pode editar esta matéria direto, sem proposta.')
    if not user_can(request.user, ARTICLES_CREATE):
        raise PermissionDenied
    if article.status != PUBLISHED:
        raise Conflict('Só matéria no ar recebe proposta de alteração.')
    if article.versions.filter(status=Status.PENDING).exists():
        raise Conflict('Esta matéria já tem uma proposta em análise.')

    form = ProposalSerializer(article, data=request.data, context={'request': request})
    form.is_valid(raise_exception=True)
    proposal = ArticleVersion.objects.create(
        article=article, base_version=article.version, author=request.user,
        status=Status.PENDING, **{**version_texts(article), **form.validated_data},
    )
    record(request, 'article_proposal.submit', article, proposal=proposal)
    # `robust`: a fila de e-mail fora do ar não derruba a proposta já gravada. Com
    # `partial` derrubaria: o Django registra o erro pelo nome da função, e ele não tem.
    transaction.on_commit(
        lambda: notify_reviewers_of_proposal.delay(str(proposal.pk)), robust=True)
    return proposal


def _lock_to_decide(request, proposal: ArticleVersion) -> Article:
    article = lock_to_decide(request, proposal)
    if proposal.status != Status.PENDING:
        raise Conflict(CLOSED.get(proposal.status, 'Esta proposta já foi decidida.'))
    if proposal.author_id == request.user.pk:
        raise PermissionDenied('Você não pode decidir a própria proposta.')
    return article


@transaction.atomic
def approve(request, proposal: ArticleVersion) -> None:
    article = _lock_to_decide(request, proposal)
    if proposal.base_version != article.version:
        raise Conflict(CLOSED[Status.OUTDATED])
    texts = version_texts(proposal)
    # De novo: a matéria citada pode ter saído do ar, e a categoria, sumido.
    if errors := article_errors(article, texts):
        raise ValidationError(api_errors(errors))

    def write(fields):
        for field, value in {**texts, **fields}.items():
            setattr(article, field, value)
        article.save()
        return article

    save_article(request, article, texts, write, proposal=proposal)
    settle(proposal, Status.APPROVED, by=request.user)
    record(request, 'article_proposal.approve', article, proposal=proposal)


@transaction.atomic
def reject(request, proposal: ArticleVersion) -> None:
    article = _lock_to_decide(request, proposal)
    form = RejectionSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    proposal.decision_note = form.validated_data['reason']
    settle(proposal, Status.REJECTED, by=request.user)
    record(request, 'article_proposal.reject', article, proposal=proposal)
