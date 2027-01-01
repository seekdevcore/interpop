"""Endereços das aprovações editoriais (ADR-052). As regras estão em `proposals.py`
e `featuring.py`; aqui, só quem chega a cada endereço e o que ele responde."""
from django.db.models.functions import Coalesce
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.users.access import user_can

from . import featuring, proposals
from .access import ARTICLE_CODES, reads_approvals, visible_to
from .approval_serializers import (
    FeatureRequestSerializer,
    VersionSerializer,
    VersionTextsSerializer,
)
from .models import Article, ArticleVersion, FeatureRequest


class TeamOnly(BasePermission):
    """Fora da equipe, nenhum destes endereços existe: 401 ou 403 confirmaria que há
    algo ali. Vale para qualquer método, porque a permissão vem antes dele."""
    def has_permission(self, request, view):
        if any(user_can(request.user, code) for code in ARTICLE_CODES):
            return True
        raise Http404


class ApprovalView(APIView):
    permission_classes = [TeamOnly]

    def _visible_articles(self):
        return Article.objects.filter(visible_to(self.request.user))

    def get_article(self, slug) -> Article:
        return get_object_or_404(self._visible_articles(), slug=slug)

    def get_row(self, rows, pk):
        return get_object_or_404(
            rows.select_related('article').filter(article__in=self._visible_articles()),
            pk=pk,
        )

    def check_reads(self, article: Article) -> None:
        if not reads_approvals(self.request.user, article):
            raise PermissionDenied


class ProposalView(ApprovalView):
    def post(self, request, slug):
        proposal = proposals.submit(request, self.get_article(slug))
        return Response(VersionSerializer(proposal).data, status=status.HTTP_201_CREATED)


class HistoryView(ApprovalView):
    def get(self, request, slug):
        article = self.get_article(slug)
        self.check_reads(article)
        return Response({
            'version': article.version,
            'versions': VersionSerializer(
                article.versions.select_related('author', 'decided_by'), many=True).data,
            'feature_requests': FeatureRequestSerializer(
                article.feature_requests.select_related('requested_by', 'decided_by'),
                many=True).data,
        })


def text_before(version: ArticleVersion) -> Article | ArticleVersion | None:
    """O que estava no ar quando este texto foi escrito. None quando nada esteve, ou
    quando a matéria é anterior ao histórico."""
    if version.status == ArticleVersion.Status.PENDING:
        return version.article
    return version.article.versions.filter(
        status__in=[ArticleVersion.Status.APPLIED, ArticleVersion.Status.APPROVED],
    ).annotate(
        # A proposta entrou no ar ao ser aprovada, e não ao ser enviada.
        on_air_at=Coalesce('decided_at', 'created_at'),
    ).filter(on_air_at__lt=version.created_at).order_by('-on_air_at').first()


class VersionView(ApprovalView):
    def get(self, request, pk):
        version = self.get_row(ArticleVersion.objects.all(), pk)
        self.check_reads(version.article)
        before = text_before(version)
        return Response({
            **VersionSerializer(version).data,
            'before': before and VersionTextsSerializer(before).data,
            'after': VersionTextsSerializer(version).data,
        })


class ProposalDecisionView(ApprovalView):
    """`decide` vem da rota: `proposals.approve` ou `proposals.reject`."""
    decide = None

    def post(self, request, pk):
        proposal = self.get_row(ArticleVersion.objects.all(), pk)
        self.decide(request, proposal)
        return Response(VersionSerializer(proposal).data)


class FeatureRequestView(ApprovalView):
    def post(self, request, slug):
        asked = featuring.ask(request, self.get_article(slug))
        return Response(
            FeatureRequestSerializer(asked).data, status=status.HTTP_201_CREATED)

    def delete(self, request, slug):
        featuring.cancel(request, self.get_article(slug))
        return Response(status=status.HTTP_204_NO_CONTENT)


class FeatureDecisionView(ApprovalView):
    decide = None

    def post(self, request, pk):
        asked = self.get_row(FeatureRequest.objects.all(), pk)
        self.decide(request, asked)
        return Response(FeatureRequestSerializer(asked).data)
