"""O que espera aprovação, em Publicações no Painel (ADR-052).

A lista diz em cada matéria o que falta decidir, e o resumo conta. Quem não lê as
aprovações não recebe nem o nome do campo.
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.articles.models import FeatureRequest

from .conftest import API

LIST_URL = f'{API}/articles/'
SUMMARY_URL = f'{API}/article-summary/'
EVERY_CODE = [
    'articles.create', 'articles.manage_own', 'articles.edit_others',
    'articles.delete_others', 'articles.review',
]


@pytest.fixture
def queue(make_article, editor_user, admin_user, propose, ask_feature):
    """Quatro matérias: uma com proposta, uma com pedido, uma com os dois, uma sem nada."""
    articles = {
        title: make_article(
            editor_user, title=title, published_at=timezone.now() - timedelta(days=1))
        for title in ('Proposta', 'Pedido', 'Ambos', 'Nada')
    }
    for title in ('Proposta', 'Ambos'):
        assert propose(articles[title]).status_code == 201
    for title in ('Pedido', 'Ambos'):
        assert ask_feature(articles[title]).status_code == 201
    return articles


def listed(client, **params):
    return {
        row['title']: row.get('awaiting', 'sem o campo')
        for row in client.get(LIST_URL, params).json()['results']
    }


# ── Na lista e na matéria ────────────────────────────────────────────────────

@pytest.mark.parametrize('person', ['editor_user', 'admin_user', 'dev_user', 'colleague'])
def test_the_team_sees_what_awaits_each_article(person, queue, client_for, request):
    client = client_for(request.getfixturevalue(person))
    assert listed(client) == {
        'Proposta': ['proposal'], 'Pedido': ['feature_request'],
        'Ambos': ['proposal', 'feature_request'], 'Nada': [],
    }
    detail = client.get(f'{LIST_URL}{queue["Ambos"].slug}/').json()
    assert detail['awaiting'] == ['proposal', 'feature_request']


@pytest.mark.parametrize('person', [None, 'reader_user'])
def test_outsiders_do_not_get_the_field_nor_the_filter(person, queue, client_for, request):
    client = client_for(request.getfixturevalue(person) if person else None)
    assert listed(client) == dict.fromkeys(queue, 'sem o campo')
    assert listed(client, awaiting='true') == dict.fromkeys(queue, 'sem o campo')
    assert 'awaiting' not in client.get(f'{LIST_URL}{queue["Ambos"].slug}/').json()


def test_who_only_manages_their_own_sees_their_own(
    queue, make_article, admin_user, editor_user, propose, client_for, allow,
):
    theirs = make_article(admin_user, title='Do admin', published_at=timezone.now())
    assert propose(theirs).status_code == 201
    allow('editor', *EVERY_CODE, allowed=False)
    allow('editor', 'articles.manage_own')

    client = client_for(editor_user)
    assert listed(client)['Do admin'] == []
    assert set(listed(client, awaiting='true')) == {'Proposta', 'Pedido', 'Ambos'}


def test_the_filter_brings_only_what_awaits(queue, client_for, admin_user):
    client = client_for(admin_user)
    assert set(listed(client, awaiting='true')) == {'Proposta', 'Pedido', 'Ambos'}
    assert set(listed(client, awaiting='false')) == set(queue)
    assert set(listed(client, awaiting='true', search='Pedido')) == {'Pedido'}


def test_decided_and_expired_leave_the_queue(queue, client_for, admin_user, decide):
    decide('article-versions', queue['Proposta'].versions.get(status='pending').pk, 'approve')
    FeatureRequest.objects.update(created_at=timezone.now() - timedelta(days=8))

    client = client_for(admin_user)
    assert set(listed(client, awaiting='true')) == {'Ambos'}
    assert listed(client)['Ambos'] == ['proposal']
    assert client.get(SUMMARY_URL).json()['awaiting'] == 1


def test_the_comment_count_is_not_multiplied(
    queue, client_for, admin_user, reader_user, editor_user, ask_feature,
):
    """A matéria com dois comentários, uma proposta e um pedido continua com dois."""
    for text in ('Um', 'Dois'):
        queue['Ambos'].comments.create(author=reader_user, content=text)
    rows = client_for(admin_user).get(LIST_URL, {'awaiting': 'true'}).json()['results']
    assert {row['title']: row['comment_count'] for row in rows} == {
        'Proposta': 0, 'Pedido': 0, 'Ambos': 2,
    }


def test_the_list_does_not_query_per_article(
    queue, make_article, editor_user, client_for, admin_user,
):
    client = client_for(admin_user)

    def count():
        with CaptureQueriesContext(connection) as queries:
            client.get(LIST_URL)
        return len(queries)

    count()  # a primeira leitura guarda as permissões de quem pede
    before = count()
    for i in range(5):
        make_article(editor_user, title=f'Mais {i}', published_at=timezone.now())
    assert count() == before


# ── No resumo dos cartões ────────────────────────────────────────────────────

def test_the_summary_counts_each_article_once(queue, client_for, admin_user):
    assert client_for(admin_user).get(SUMMARY_URL).json() == {
        'total': 4, 'published': 4, 'draft': 0, 'awaiting': 3,
    }


def test_the_summary_counts_only_for_who_decides(
    queue, client_for, editor_user, admin_user, allow,
):
    assert 'awaiting' not in client_for(editor_user).get(SUMMARY_URL).json()

    allow('admin', 'articles.review', allowed=False)
    admin_user.refresh_from_db()
    assert 'awaiting' not in client_for(admin_user).get(SUMMARY_URL).json()


def test_review_alone_opens_the_summary(queue, client_for, colleague, allow):
    allow('editor', *EVERY_CODE, allowed=False)
    allow('editor', 'articles.review')
    assert client_for(colleague).get(SUMMARY_URL).json()['awaiting'] == 3
