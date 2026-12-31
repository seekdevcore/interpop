"""Paginação da busca: cada matéria aparece uma vez só, na ordem da lista.

Os três primeiros testes valem para os dois bancos (o caminho do SQLite e o do
PostgreSQL). O último é só do PostgreSQL: lá a nota cai com a idade da matéria,
e a lista precisa continuar a mesma enquanto o relógio anda.
"""
from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone

import pytest
from django.apps import apps
from django.db import connection
from django.test import override_settings

from apps.articles.models import Article
from apps.search.dto import QuerySpec, ResultItem
from apps.search.services import SearchService


PER_PAGE = 3
MAX_PAGES = 10


def _publish(author, published_at: list[datetime]) -> list[Article]:
    """Uma matéria por data, todas com o mesmo texto (mesma nota de texto)."""
    return [
        Article.objects.create(
            title='O kpop e o soft power', excerpt='Resumo', body='Texto',
            author=author, status=Article.Status.PUBLISHED, published_at=when,
        )
        for when in published_at
    ]


def _walk(pause: float = 0.0) -> list[list[ResultItem]]:
    """Todas as páginas, seguindo o cursor como o "Carregar mais" faz."""
    pages: list[list[ResultItem]] = []
    cursor = None
    while len(pages) < MAX_PAGES:
        page = SearchService().query(
            QuerySpec(q='kpop', per_page=PER_PAGE, cursor=cursor),
        )
        pages.append(list(page.results))
        cursor = page.next_cursor
        if cursor is None:
            return pages
        time.sleep(pause)
    pytest.fail(f'a lista não terminou em {MAX_PAGES} páginas')


def _ids(pages: list[list[ResultItem]]) -> list:
    return [item.article_id for page in pages for item in page]


def test_pages_cover_every_article_once(editor_user) -> None:
    base = datetime(2026, 5, 1, 12, tzinfo=timezone.utc)
    articles = _publish(editor_user, [base - timedelta(days=n) for n in range(8)])

    pages = _walk()

    assert [len(page) for page in pages] == [3, 3, 2]
    assert _ids(pages) == [a.id for a in articles]


def test_pages_cover_every_article_once_when_dates_tie(editor_user) -> None:
    """Nota e data iguais: quem desempata é o id, em ordem crescente."""
    when = datetime(2026, 5, 1, 12, tzinfo=timezone.utc)
    articles = _publish(editor_user, [when] * 8)

    assert _ids(_walk()) == sorted(a.id for a in articles)


def test_total_estimate_counts_pages_already_seen(editor_user) -> None:
    """ADR-025: na 3ª página, a estimativa inclui as duas anteriores."""
    base = datetime(2026, 5, 1, 12, tzinfo=timezone.utc)
    _publish(editor_user, [base - timedelta(days=n) for n in range(8)])

    cursor = None
    for _ in range(3):
        page = SearchService().query(
            QuerySpec(q='kpop', per_page=PER_PAGE, cursor=cursor),
        )
        cursor = page.next_cursor

    assert cursor is None
    assert page.total_estimate >= 8


@pytest.mark.requires_postgres
# Transação de verdade: dentro da transação de um teste comum, o relógio do
# banco fica parado e o problema não aparece. `available_apps` faz a limpeza
# usar TRUNCATE ... CASCADE (a search_index aponta para articles).
@pytest.mark.django_db(
    transaction=True, available_apps=[app.name for app in apps.get_app_configs()],
)
@pytest.mark.skipif(
    connection.vendor != 'postgresql', reason='a nota por idade só existe no PostgreSQL',
)
# Meia-vida de 1 segundo: a nota muda muito entre uma página e outra.
@override_settings(SEARCH_RECENCY_HALF_LIFE_DAYS=1 / 86400)
def test_pages_do_not_repeat_while_the_clock_runs(editor_user) -> None:
    """A nota de todas as páginas é a do instante da primeira."""
    now = datetime.now(timezone.utc)
    articles = _publish(
        editor_user, [now - timedelta(milliseconds=5 * n) for n in range(8)],
    )

    pages = _walk(pause=0.1)

    assert _ids(pages) == [a.id for a in articles]
