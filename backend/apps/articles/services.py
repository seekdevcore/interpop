"""Service layer puro do app ``articles`` (ADR-017).

``list_authors`` deriva a lista de autores de ``Article`` (fonte canônica),
NÃO da ``SearchIndex`` (ADR-046, refino: coesão > reuso da projeção de busca;
ORM-native, testável em SQLite). Só usuários com ≥1 artigo ``status='published'``
aparecem — anti-enumeração: a resposta nunca expõe leitores, contas inativas
nem PII.
"""
from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db.models import Count, Q, QuerySet

from .models import Article

User = get_user_model()

_Q_MIN = 2   # search-as-you-type só filtra a partir de 2 chars
_Q_MAX = 60  # corta termos patológicos antes do ILIKE


def list_authors(q: str | None = None) -> QuerySet:
    """Autores com ≥1 artigo publicado, ordenados por nº de artigos (desc).

    ``q`` (opcional, ≥2 chars após strip) filtra por nome via ``icontains``
    — em Postgres usa índice GIN ``pg_trgm`` (perf; ver ADR-046), em SQLite faz
    seq scan (conjunto de autores é pequeno). ``q`` é truncado em 60 chars.
    """
    qs = (
        User.objects.annotate(
            article_count=Count(
                'articles',
                filter=Q(articles__status=Article.Status.PUBLISHED),
                distinct=True,
            )
        )
        .filter(article_count__gt=0)
        .order_by('-article_count', 'first_name', 'last_name')
    )
    if q:
        term = q.strip()[:_Q_MAX]
        if len(term) >= _Q_MIN:
            qs = qs.filter(
                Q(first_name__icontains=term) | Q(last_name__icontains=term)
            )
    return qs
