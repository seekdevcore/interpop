"""Duas pessoas ao mesmo tempo nas aprovações editoriais (ADR-052).

O SQLite serializa as escritas, então a disputa só existe no PostgreSQL, que é
o banco da produção. Fora dele estes testes são pulados.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import connection
from rest_framework.test import APIClient

from apps.articles.models import Article, ArticleVersion, Category, FeatureRequest

from .conftest import API

ROUNDS = 15

pytestmark = [
    pytest.mark.requires_postgres,
    # `available_apps` faz a limpeza usar TRUNCATE ... CASCADE: a search_index
    # nasce de SQL próprio, o Django não a conhece e ela aponta para articles.
    pytest.mark.django_db(
        transaction=True, available_apps=[app.name for app in apps.get_app_configs()],
    ),
    pytest.mark.skipif(
        connection.vendor != 'postgresql', reason='a disputa só existe no PostgreSQL',
    ),
]


def together(*calls):
    """Cada chamada é `(pessoa, método, endereço, dados)`; todas partem juntas."""
    start = Barrier(len(calls))

    def ask(call):
        person, method, path, data = call
        try:
            client = APIClient()
            client.force_authenticate(person)
            start.wait(timeout=10)
            return getattr(client, method)(f'{API}/{path}', data, format='json').status_code
        finally:
            connection.close()

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(ask, calls))


@pytest.fixture
def people():
    return {
        name: get_user_model().objects.create_user(
            username=name, email=f'{name}@interpop.test', password=None, role=role,
        )
        for name, role in [
            ('autor', 'editor'), ('colega', 'editor'), ('admin1', 'admin'), ('admin2', 'admin'),
        ]
    }


@pytest.fixture
def new_article(people):
    # A limpeza entre testes apaga também as categorias da migration.
    category = Category.objects.create(name='Disputa')

    def _make(n, **fields):
        return Article.objects.create(**{
            'author': people['autor'], 'category': category, 'title': f'Matéria {n}',
            'slug': f'materia-{n}', 'excerpt': 'Resumo.', 'body': 'Corpo.',
            'cover_image': 'covers/x.png', 'cover_caption': 'Foto: X',
            'status': 'published', **fields,
        })
    return _make


def _proposal(article, person, title='Proposto'):
    return ArticleVersion.objects.create(
        article=article, base_version=article.version, author=person, status='pending',
        title=title, excerpt=article.excerpt, body=article.body,
        category=article.category, cover_caption=article.cover_caption,
    )


def test_the_same_proposal_approved_twice_counts_once(people, new_article):
    for n in range(ROUNDS):
        article = new_article(n)
        path = f'article-versions/{_proposal(article, people["colega"]).pk}/approve/'
        answers = together(
            (people['admin1'], 'post', path, {}), (people['admin2'], 'post', path, {}))
        article.refresh_from_db()
        assert sorted(answers) == [200, 409]
        assert article.version == 2


def test_approval_and_the_authors_save_never_lose_text(people, new_article):
    """Um dos dois vence e o outro recebe 409: nunca os dois, nunca um por cima."""
    for n in range(ROUNDS):
        article = new_article(n)
        proposal = _proposal(article, people['colega'])
        approved, saved = together(
            (people['admin1'], 'post', f'article-versions/{proposal.pk}/approve/', {}),
            (people['autor'], 'patch', f'articles/{article.slug}/',
             {'title': 'Do autor', 'version': 1}),
        )
        article.refresh_from_db()
        proposal.refresh_from_db()
        assert (approved, saved, article.title, proposal.status) in [
            (200, 409, 'Proposto', 'approved'), (409, 200, 'Do autor', 'outdated'),
        ]
        assert article.version == 2


@pytest.mark.parametrize('path, data, model', [
    ('proposals', {'title': 'Proposto', 'version': 1}, ArticleVersion),
    ('feature-request', {}, FeatureRequest),
])
def test_two_requests_together_leave_one_pending(path, data, model, people, new_article):
    sender = people['colega' if path == 'proposals' else 'autor']
    for n in range(ROUNDS):
        article = new_article(n)
        call = (sender, 'post', f'articles/{article.slug}/{path}/', data)
        assert sorted(together(call, call)) == [201, 409]
        assert model.objects.filter(article=article, status='pending').count() == 1


def test_two_approved_together_leave_one_featured(people, new_article):
    for n in range(ROUNDS):
        calls = [
            (admin, 'post', 'feature-requests/{}/approve/'.format(
                FeatureRequest.objects.create(
                    article=new_article(f'{n}-{i}'), requested_by=people['autor']).pk), {})
            for i, admin in enumerate([people['admin1'], people['admin2']])
        ]
        assert together(*calls) == [200, 200]
        assert Article.objects.filter(is_featured=True).count() == 1


def test_saving_the_featured_article_during_the_swap_does_not_block(people, new_article):
    """Quem salva a matéria em destaque e quem troca o destaque travam as mesmas
    linhas em ordens diferentes: nenhum dos dois pode ficar preso."""
    for n in range(ROUNDS):
        top, next_one = new_article(f'{n}-topo', is_featured=True), new_article(f'{n}-nova')
        assert together(
            (people['autor'], 'patch', f'articles/{top.slug}/', {'title': 'Editada'}),
            (people['admin1'], 'patch', f'articles/{next_one.slug}/', {'is_featured': True}),
        ) == [200, 200]
        assert list(Article.objects.filter(is_featured=True)) == [next_one]
