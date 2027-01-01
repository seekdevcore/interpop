"""
Publicações no Painel (Fatia 11, P7): o resumo dos cartões e a ordem da lista.
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from apps.articles.models import Article, Category
from apps.users.models import RolePermission

LIST_URL = '/api/v1/articles/'
SUMMARY_URL = '/api/v1/article-summary/'

ARTICLE_CODES = [
    'articles.create',
    'articles.manage_own',
    'articles.edit_others',
    'articles.delete_others',
    'articles.review',
]


@pytest.fixture
def category(db):
    return Category.objects.get_or_create(
        slug='test-painel', defaults={'name': 'Test Painel'},
    )[0]


@pytest.fixture
def make_articles(category):
    """`make_articles(pessoa, 'draft', 3)` cria três rascunhos dela."""
    def _make(author, status, count):
        return Article.objects.bulk_create([
            Article(
                author=author, category=category, title=f'{status} {i}',
                slug=f'{status}-{i}-{author.pk.hex[:8]}', excerpt='Resumo.',
                body='Corpo.', status=status,
                published_at=timezone.now() if status == 'published' else None,
            )
            for i in range(count)
        ])
    return _make


@pytest.fixture
def allow_only(db):
    """`allow_only('editor', 'articles.create')` desliga as outras `articles.*`."""
    def _set(role, *codes):
        for code in ARTICLE_CODES:
            RolePermission.objects.update_or_create(
                role=role, permission=code, defaults={'allowed': code in codes},
            )
    return _set


# ── Resumo dos cartões: quem lê ──────────────────────────────────────────────

@pytest.mark.parametrize('viewer, expected', [
    (None,          401),
    ('reader_user', 403),
    ('editor_user', 200),
    ('admin_user',  200),
    ('dev_user',    200),
])
def test_summary_access_with_the_initial_permissions(
    viewer, expected, request, api_client, authed_client_factory, db,
):
    api = authed_client_factory(request.getfixturevalue(viewer)) if viewer else api_client
    assert api.get(SUMMARY_URL).status_code == expected


@pytest.mark.parametrize('code', ARTICLE_CODES)
def test_any_article_permission_opens_the_summary(
    code, editor_user, authed_client_factory, allow_only,
):
    allow_only('editor', code)
    assert authed_client_factory(editor_user).get(SUMMARY_URL).status_code == 200


@pytest.mark.parametrize('role', ['editor', 'admin'])
def test_without_article_permissions_there_is_no_summary(
    role, request, authed_client_factory, allow_only,
):
    allow_only(role)
    user = request.getfixturevalue(f'{role}_user')
    assert authed_client_factory(user).get(SUMMARY_URL).status_code == 403


def test_banned_editor_cannot_read_the_summary(editor_user, authed_client_factory):
    editor_user.is_banned = True
    editor_user.save(update_fields=['is_banned'])
    resp = authed_client_factory(editor_user).get(SUMMARY_URL)
    assert resp.status_code == 403
    assert resp.json()['detail'] == 'Sua conta foi suspensa.'


# ── Resumo dos cartões: o que conta ──────────────────────────────────────────

def test_summary_counts_every_article_the_person_can_see(
    editor_user, admin_user, authed_client_factory, make_articles,
):
    """Mais de uma página (20) de cada, para o número não ser o da página."""
    make_articles(admin_user, 'published', 23)
    make_articles(admin_user, 'draft', 21)
    make_articles(editor_user, 'draft', 2)

    body = authed_client_factory(editor_user).get(SUMMARY_URL).json()
    assert body == {'total': 46, 'published': 23, 'draft': 23}


def test_summary_of_an_empty_collection(editor_user, authed_client_factory):
    body = authed_client_factory(editor_user).get(SUMMARY_URL).json()
    assert body == {'total': 0, 'published': 0, 'draft': 0}


@pytest.mark.parametrize('codes, drafts', [
    (['articles.create'], 5),
    (['articles.manage_own'], 2),
    (['articles.edit_others'], 0),
    (['articles.delete_others'], 0),
])
def test_summary_follows_the_same_rule_as_the_list(
    codes, drafts, editor_user, admin_user, authed_client_factory,
    make_articles, allow_only,
):
    make_articles(admin_user, 'published', 4)
    make_articles(admin_user, 'draft', 3)
    make_articles(editor_user, 'draft', 2)
    allow_only('editor', *codes)

    api = authed_client_factory(editor_user)
    body = api.get(SUMMARY_URL).json()
    assert body == {'total': 4 + drafts, 'published': 4, 'draft': drafts}
    assert api.get(LIST_URL).json()['count'] == body['total']
    assert api.get(LIST_URL, {'status': 'draft'}).json()['count'] == drafts


def test_summary_counts_in_one_query(
    editor_user, authed_client_factory, make_articles,
):
    make_articles(editor_user, 'draft', 3)
    api = authed_client_factory(editor_user)
    with CaptureQueriesContext(connection) as queries:
        api.get(SUMMARY_URL)
    on_articles = [q for q in queries if 'FROM "articles"' in q['sql']]
    assert len(on_articles) == 1


def test_an_article_called_summary_keeps_its_address(
    editor_user, category, client,
):
    for slug in ('summary', 'article-summary'):
        Article.objects.create(
            author=editor_user, category=category, title='Summary', slug=slug,
            excerpt='Resumo.', body='Corpo.', status='published',
            published_at=timezone.now(),
        )
        assert client.get(f'{LIST_URL}{slug}/').json()['slug'] == slug


# ── Ordem da lista ───────────────────────────────────────────────────────────

def _place(article, *, created, published=None):
    """Datas em dias atrás (`created_at` é auto_now_add, só muda por UPDATE)."""
    now = timezone.now()
    Article.objects.filter(pk=article.pk).update(
        created_at=now - timedelta(days=created),
        published_at=None if published is None else now - timedelta(days=published),
    )


def test_drafts_come_first_then_the_newest_published(
    editor_user, authed_client_factory, make_articles,
):
    old, new = make_articles(editor_user, 'published', 2)
    older_draft, newer_draft, unpublished = make_articles(editor_user, 'draft', 3)
    _place(old, created=1, published=40)
    _place(new, created=90, published=2)
    _place(older_draft, created=60)
    _place(newer_draft, created=30)
    # Já esteve no ar e voltou a rascunho: vale a data que a lista mostra.
    _place(unpublished, created=80, published=50)

    results = authed_client_factory(editor_user).get(LIST_URL).json()['results']
    assert [a['slug'] for a in results] == [
        a.slug for a in (newer_draft, unpublished, older_draft, new, old)
    ]


def test_visitors_get_the_newest_published_first(
    editor_user, client, make_articles,
):
    old, new = make_articles(editor_user, 'published', 2)
    _place(old, created=1, published=40)
    _place(new, created=90, published=2)
    results = client.get(LIST_URL).json()['results']
    assert [a['slug'] for a in results] == [new.slug, old.slug]


def test_pages_do_not_repeat_articles_with_the_same_date(
    editor_user, authed_client_factory, make_articles,
):
    make_articles(editor_user, 'draft', 45)
    moment = timezone.now()
    Article.objects.update(created_at=moment)

    api = authed_client_factory(editor_user)
    slugs = [
        a['slug']
        for page in (1, 2, 3)
        for a in api.get(LIST_URL, {'page': page}).json()['results']
    ]
    assert len(slugs) == 45
    assert len(set(slugs)) == 45


def test_an_explicit_ordering_still_wins(
    editor_user, authed_client_factory, make_articles,
):
    (published,) = make_articles(editor_user, 'published', 1)
    make_articles(editor_user, 'draft', 1)
    Article.objects.filter(pk=published.pk).update(view_count=9)
    results = authed_client_factory(editor_user).get(
        LIST_URL, {'ordering': '-view_count'},
    ).json()['results']
    assert results[0]['slug'] == published.slug
