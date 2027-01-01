from django.core.cache import cache
from django.db import transaction
from django.db.models import Case, Count, F, Q, Value, When
from django.db.models.functions import Coalesce
from rest_framework import generics, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.utils import get_client_ip
from apps.users.access import user_can
from apps.users.permission_catalog import ARTICLES_REVIEW
from apps.users.permissions import ArticleAccess, Can, IsNotBanned
from .access import ARTICLE_CODES, awaits_feature, awaits_proposal, visible_to, with_awaiting
from .models import Article, Category
from .saving import lock_unchanged, save_article
from .serializers import (
    ArticleDetailSerializer,
    ArticleListSerializer,
    ArticleWriteSerializer,
    CategorySerializer,
)


# IP extraction moved to apps.audit.utils.get_client_ip (C13) — single
# source of truth para o IP do visitante.


# Rascunhos no topo; dentro de cada grupo, da data mais nova para a mais antiga.
# É a data que a lista do Painel mostra. O Coalesce também evita o NULL, que o
# SQLite põe no fim e o Postgres no começo; o `pk` desempata, para uma matéria
# não aparecer em duas páginas.
DRAFTS_THEN_NEWEST = (
    Case(When(status=Article.Status.DRAFT, then=Value(0)), default=Value(1)),
    Coalesce('published_at', 'created_at').desc(),
    'pk',
)


class CategoryListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class   = CategorySerializer
    queryset           = Category.objects.all()


class ArticleListView(generics.ListCreateAPIView):
    permission_classes = [ArticleAccess]
    # Busca full-text simples (icontains) em title, excerpt, body e autor.
    # SQLite + Postgres ambos suportam — sem dep extra.
    search_fields      = ['title', 'excerpt', 'body', 'author__first_name', 'author__last_name']
    filterset_fields   = ['category__slug', 'status', 'is_featured']
    ordering_fields    = ['published_at', 'view_count', 'created_at']

    def get_queryset(self):
        # .annotate(Count(...)) injeta GROUP BY → Django marca o queryset como
        # "unordered" (QuerySet.ordered=False) mesmo com Meta.ordering, pois
        # ordem default de query agregada é considerada não-confiável. Sem um
        # order_by EXPLÍCITO o paginador do DRF dispara UnorderedObjectListWarning
        # e pode paginar inconsistente.
        user = self.request.user
        articles = with_awaiting(Article.objects.filter(
            visible_to(user)
        ).select_related('author', 'category').annotate(
            comment_count=Count('comments', filter=Q(comments__is_deleted=False))
        ).order_by(*DRAFTS_THEN_NEWEST), user)
        # A fila das aprovações. Para quem não a lê, o filtro não faz nada: nem a
        # quantidade de resultados conta que existe uma.
        if (
            self.request.query_params.get('awaiting') == 'true'
            and 'awaits_proposal' in articles.query.annotations
        ):
            articles = articles.filter(Q(awaits_proposal=True) | Q(awaits_feature=True))
        return articles

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return ArticleWriteSerializer
        return ArticleListSerializer

    def perform_create(self, serializer):
        save_article(
            self.request, None, serializer.validated_data,
            lambda fields: serializer.save(**fields),
        )


class ArticleSummaryView(APIView):
    """Contagens dos cartões de Publicações no Painel, do banco inteiro (P7).

    Conta o que a pessoa vê na lista (`visible_to`), por status. Abre com
    qualquer `articles.*`, como a seção.
    """
    permission_classes = [IsNotBanned, Can(*ARTICLE_CODES)]

    def get(self, request):
        counts = {
            value: Count('pk', filter=Q(status=value))
            for value in Article.Status.values
        }
        if user_can(request.user, ARTICLES_REVIEW):
            counts['awaiting'] = Count('pk', filter=awaits_proposal() | awaits_feature())
        return Response(
            Article.objects.filter(visible_to(request.user)).aggregate(
                total=Count('pk'), **counts,
            )
        )


class ArticleDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [ArticleAccess]
    lookup_field       = 'slug'

    def get_queryset(self):
        """Rascunho que a pessoa não vê responde 404, e não 403: o endereço
        não confirma que a matéria existe."""
        user = self.request.user
        return with_awaiting(
            Article.objects.filter(visible_to(user)).select_related('author', 'category'),
            user,
        )

    def get_serializer_class(self):
        if self.request.method in ('PUT', 'PATCH'):
            return ArticleWriteSerializer
        return ArticleDetailSerializer

    @transaction.atomic
    def perform_update(self, serializer):
        lock_unchanged(serializer.instance)
        save_article(
            self.request, serializer.instance, serializer.validated_data,
            lambda fields: serializer.save(**fields),
        )


class ArticleViewCountView(APIView):
    """Bump de view_count em artigo publicado, com bucket anti-abuse.

    Bucket: 1 incremento por (slug, IP) a cada 5min. Resposta é sempre 204
    — mesmo quando o bucket bloqueia — porque o frontend não precisa saber
    se o view foi contado ou não (não afeta UX). Atacante que dispara
    `curl POST` em loop não consegue inflar a métrica para o mesmo artigo
    mais que 12×/hora a partir de um único IP.

    Limitação conhecida (até A20 — Redis entrar): em produção com gunicorn
    workers=3, cada worker tem seu próprio LocMemCache → mesmo IP pode
    atingir até 3 buckets distintos = ~36×/hora. Aceitável como melhoria
    intermediária; resolve quando o cache for compartilhado via Redis.

    Item C4 do Improvement-system.md §11.1.
    """
    permission_classes = [AllowAny]

    BUCKET_TTL = 300  # 5 minutos

    def post(self, request, slug):
        bucket_key = f'view_count:{slug}:{get_client_ip(request) or "0.0.0.0"}'
        if cache.get(bucket_key):
            return Response(status=status.HTTP_204_NO_CONTENT)

        # `add` é atômico (returns False se key já existe), evita race entre
        # duas requests simultâneas do mesmo IP que ambas passariam no get().
        if not cache.add(bucket_key, True, timeout=self.BUCKET_TTL):
            return Response(status=status.HTTP_204_NO_CONTENT)

        Article.objects.filter(slug=slug, status='published').update(
            view_count=F('view_count') + 1
        )
        return Response(status=status.HTTP_204_NO_CONTENT)
