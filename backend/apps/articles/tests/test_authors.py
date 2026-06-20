"""Testes do endpoint ``GET /api/v1/authors/`` (F-31 — filtro de autor).

Deriva de ``Article`` com ``status='published'`` (ADR-046, refino: fonte
canônica = Article, não SearchIndex). Garantias verificadas:

- só autores com ≥1 artigo PUBLICADO aparecem (leitor comum e autor só-rascunho
  ficam de fora) — anti-enumeração de usuários (top-web-vulnerabilities);
- resposta SEM PII: apenas ``id`` + ``name`` + ``article_count`` (sem
  ``email``/``username``/``role``);
- filtro ``?q=`` por nome (``icontains`` — Postgres usa GIN trigram, SQLite
  faz seq scan, mesma semântica);
- detail ``/authors/<id>/`` resolve o label do chip em cold-load da URL.
"""
from __future__ import annotations

import json

import pytest
from rest_framework.test import APIClient

from apps.articles.models import Article, Category


URL = '/api/v1/authors/'


@pytest.fixture
def api_client() -> APIClient:
    return APIClient()


@pytest.fixture
def category(db) -> Category:
    obj, _ = Category.objects.get_or_create(
        slug='test-cat', defaults={'name': 'Test Cat'},
    )
    return obj


@pytest.fixture
def make_article(db, category):
    def _make(author, status=Article.Status.PUBLISHED, title='Test Article'):
        return Article.objects.create(
            author=author,
            category=category,
            title=title,
            slug=f"{title.lower().replace(' ', '-')}-{author.pk.hex[:6]}",
            excerpt='Excerpt for tests.',
            body='Body content used in tests, long enough to be plausible.',
            status=status,
        )
    return _make


def test_lists_only_authors_with_published_articles(
    api_client, editor_user, reader_user, make_article
) -> None:
    make_article(editor_user)  # publicado
    resp = api_client.get(URL)
    assert resp.status_code == 200
    ids = [a['id'] for a in resp.data['results']]
    assert str(editor_user.id) in ids       # publicou → aparece
    assert str(reader_user.id) not in ids    # leitor sem artigo → não aparece


def test_author_with_only_draft_is_excluded(
    api_client, editor_user, admin_user, make_article
) -> None:
    make_article(editor_user, status=Article.Status.PUBLISHED)
    make_article(admin_user, status=Article.Status.DRAFT, title='Draft One')
    resp = api_client.get(URL)
    ids = [a['id'] for a in resp.data['results']]
    assert str(editor_user.id) in ids
    assert str(admin_user.id) not in ids     # só rascunho → fora


def test_response_excludes_pii(api_client, editor_user, make_article) -> None:
    make_article(editor_user)
    resp = api_client.get(URL)
    item = resp.data['results'][0]
    assert set(item.keys()) == {'id', 'name', 'article_count'}
    payload = json.dumps(resp.data)
    assert editor_user.email not in payload
    assert editor_user.username not in payload


def test_article_count_reflects_only_published(
    api_client, editor_user, make_article
) -> None:
    make_article(editor_user, title='A One')
    make_article(editor_user, title='A Two')
    make_article(editor_user, title='A Draft', status=Article.Status.DRAFT)
    resp = api_client.get(URL)
    item = next(a for a in resp.data['results'] if a['id'] == str(editor_user.id))
    assert item['article_count'] == 2  # rascunho não conta
    assert item['name'] == editor_user.full_name


def test_q_filters_by_name(
    api_client, editor_user, admin_user, make_article
) -> None:
    make_article(editor_user)  # full_name "Redator Teste"
    make_article(admin_user)   # full_name "Admin Teste"
    resp = api_client.get(f'{URL}?q=Redator')
    names = [a['name'] for a in resp.data['results']]
    assert any('Redator' in n for n in names)
    assert all('Admin' not in n for n in names)


def test_detail_resolves_author_label(
    api_client, editor_user, make_article
) -> None:
    make_article(editor_user)
    resp = api_client.get(f'{URL}{editor_user.id}/')
    assert resp.status_code == 200
    assert resp.data['id'] == str(editor_user.id)
    assert resp.data['name'] == editor_user.full_name
    assert 'article_count' in resp.data
    assert 'email' not in resp.data
