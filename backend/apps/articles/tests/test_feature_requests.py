"""Destaque da home: quem marca, e o pedido de quem não marca (ADR-052, 5, 6, 21 a 27)."""
from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.articles.models import Article, FeatureRequest

from .conftest import API


def patch(client, article, **data):
    resp = client.patch(f'{API}/articles/{article.slug}/', data, format='json')
    article.refresh_from_db()
    return resp


def answer(decide, asked, verb, **kw):
    resp = decide('feature-requests', asked.pk, verb, **kw)
    asked.refresh_from_db()
    return resp


@pytest.fixture
def pending(article, ask_feature):
    assert ask_feature(article).status_code == 201
    return FeatureRequest.objects.get()


@pytest.fixture
def age():
    """Envelhece o pedido (`created_at` é auto_now_add, só muda por UPDATE)."""
    def _set(asked, **ago):
        FeatureRequest.objects.filter(pk=asked.pk).update(
            created_at=timezone.now() - timedelta(**ago))
    return _set


# ── A marca é só de quem aprova ──────────────────────────────────────────────

def test_editor_does_not_feature_when_creating(
    client_for, editor_user, category, tiny_image,
):
    for status in ('draft', 'published'):
        tiny_image.seek(0)
        resp = client_for(editor_user).post(f'{API}/articles/', {
            'title': 'Nova', 'excerpt': 'R.', 'body': 'C.', 'status': status,
            'category_id': category.pk, 'cover_image': tiny_image,
            'cover_caption': 'Foto: X', 'is_featured': 'true',
        }, format='multipart')
        assert (resp.status_code, resp.json()['is_featured']) == (201, False)
    assert not Article.objects.filter(is_featured=True).exists()


def test_editor_does_not_feature_when_editing_publishing_or_republishing(
    client_for, editor_user, make_article, admin_user,
):
    on_top = make_article(admin_user, title='Destaque', is_featured=True)
    draft = make_article(editor_user, status='draft')
    client = client_for(editor_user)
    for change in ({'title': 'Outro'}, {'status': 'published'}, {'status': 'draft'},
                   {'status': 'published'}):
        resp = patch(client, draft, is_featured=True, **change)
        assert (resp.status_code, resp.json()['is_featured']) == (200, False)
    on_top.refresh_from_db()
    assert on_top.is_featured


def test_editor_does_not_take_the_mark_off_by_saving(
    client_for, editor_user, make_article,
):
    """O formulário do editor manda o campo; o valor real volta na resposta."""
    article = make_article(editor_user, is_featured=True)
    resp = patch(client_for(editor_user), article, title='Outro', is_featured=False)
    assert resp.json()['is_featured'] is True
    assert article.is_featured


def test_editor_with_the_permission_features(client_for, editor_user, article, allow):
    allow('editor', 'articles.review')
    assert patch(client_for(editor_user), article, is_featured=True).status_code == 200
    assert article.is_featured


def test_review_features_anyones_article_but_changes_nothing_else(
    client_for, colleague, article, allow,
):
    """Sem `articles.edit_others`: a marca sim, o texto não."""
    allow('editor', 'articles.review')
    client = client_for(colleague)
    assert patch(client, article, is_featured=True, version=1).status_code == 200
    assert article.is_featured
    assert patch(client, article, is_featured=False, title='Outro').status_code == 403
    assert patch(client, article, version=1).status_code == 403
    assert (article.is_featured, article.title) == (True, 'No ar')


def test_without_review_the_mark_alone_opens_nothing(client_for, colleague, article):
    assert patch(client_for(colleague), article, is_featured=True).status_code == 403


def test_leaving_the_air_takes_the_mark_off(
    client_for, editor_user, admin_user, make_article,
):
    """Senão o editor republicaria a matéria para voltar ao topo sem pedir."""
    article = make_article(editor_user, is_featured=True)
    client = client_for(editor_user)
    patch(client, article, status='draft')
    assert not article.is_featured

    on_top = make_article(admin_user, title='Novo destaque', is_featured=True)
    patch(client, article, status='published')
    on_top.refresh_from_db()
    assert (article.is_featured, on_top.is_featured) == (False, True)


# ── Pedir e cancelar ─────────────────────────────────────────────────────────

def test_asking(article, ask_feature, editor_user):
    resp = ask_feature(article)
    assert resp.status_code == 201
    asked = FeatureRequest.objects.get()
    assert (asked.status, asked.requested_by, asked.article) == (
        'pending', editor_user, article)
    assert resp.json()['status'] == 'pending'
    article.refresh_from_db()
    assert (article.is_featured, article.version) == (False, 1)


def test_one_pending_request_per_article(article, pending, ask_feature):
    assert ask_feature(article).status_code == 409
    assert FeatureRequest.objects.count() == 1


def test_only_an_article_on_air_that_is_not_featured(make_article, editor_user, ask_feature):
    draft = make_article(editor_user, status='draft')
    on_top = make_article(editor_user, title='Destaque', is_featured=True)
    for article in (draft, on_top):
        assert ask_feature(article).status_code == 409
    assert not FeatureRequest.objects.exists()


def test_cancelling_frees_the_article_to_ask_again(
    article, pending, ask_feature, client_for, editor_user,
):
    url = f'{API}/articles/{article.slug}/feature-request/'
    client = client_for(editor_user)
    assert client.delete(url).status_code == 204
    pending.refresh_from_db()
    assert pending.status == 'cancelled'
    assert client.delete(url).status_code == 409
    assert ask_feature(article).status_code == 201


# ── Decidir ──────────────────────────────────────────────────────────────────

def test_approving_swaps_the_featured_article(
    article, pending, decide, make_article, admin_user,
):
    old = make_article(admin_user, title='Destaque antigo', is_featured=True)
    resp = answer(decide, pending, 'approve')
    assert (resp.status_code, resp.json()['status']) == (200, 'approved')
    old.refresh_from_db()
    article.refresh_from_db()
    assert (old.is_featured, article.is_featured) == (False, True)
    assert (pending.status, pending.decided_by) == ('approved', admin_user)
    assert (article.version, article.edited_at) == (1, None)


def test_article_off_the_air_is_not_featured(
    article, pending, decide, client_for, editor_user,
):
    patch(client_for(editor_user), article, status='draft')
    resp = answer(decide, pending, 'approve')
    assert resp.status_code == 409
    assert 'no ar' in resp.json()['detail']
    article.refresh_from_db()
    assert (article.is_featured, pending.status) == (False, 'pending')
    assert answer(decide, pending, 'reject').status_code == 200


@pytest.mark.parametrize('reason', ['', 'Já temos destaque hoje.'])
def test_rejecting_takes_an_optional_reason(reason, article, pending, decide):
    resp = answer(decide, pending, 'reject', reason=reason)
    assert resp.status_code == 200
    assert (pending.status, pending.decline_reason) == ('rejected', reason)
    article.refresh_from_db()
    assert not article.is_featured


def test_the_reason_has_a_limit(pending, decide):
    resp = answer(decide, pending, 'reject', reason='a' * 301)
    assert (resp.status_code, list(resp.json())) == (400, ['reason'])


def test_a_decided_request_is_not_decided_again(pending, decide, dev_user):
    answer(decide, pending, 'reject')
    for verb in ('approve', 'reject'):
        assert answer(decide, pending, verb, by=dev_user).status_code == 409


def test_featuring_directly_settles_the_pending_request(
    article, pending, client_for, admin_user,
):
    patch(client_for(admin_user), article, is_featured=True)
    pending.refresh_from_db()
    assert (pending.status, pending.decided_by) == ('approved', admin_user)


# ── Vencer ───────────────────────────────────────────────────────────────────

def test_it_lasts_seven_days(article, pending, decide, age, ask_feature):
    age(pending, days=7, minutes=-1)
    assert ask_feature(article).status_code == 409
    assert answer(decide, pending, 'approve').status_code == 200


@pytest.mark.parametrize('verb', ['approve', 'reject'])
def test_expired_is_not_decided(verb, article, pending, decide, age):
    age(pending, days=7)
    resp = answer(decide, pending, verb)
    assert resp.status_code == 409
    assert 'venceu' in resp.json()['detail']
    article.refresh_from_db()
    assert not article.is_featured


def test_expired_gives_way_to_another(article, pending, age, ask_feature, client_for, editor_user):
    age(pending, days=8)
    client = client_for(editor_user)
    assert client.delete(f'{API}/articles/{article.slug}/feature-request/').status_code == 409

    assert ask_feature(article).status_code == 201
    pending.refresh_from_db()
    assert (pending.status, pending.decided_by) == ('expired', None)
    assert FeatureRequest.objects.filter(status='pending').count() == 1


def test_expired_reads_as_expired_before_it_is_written(
    article, pending, age, client_for, editor_user,
):
    age(pending, days=8)
    url = f'{API}/articles/{article.slug}/history/'
    assert client_for(editor_user).get(url).json()['feature_requests'][0]['status'] == 'expired'
    pending.refresh_from_db()
    assert pending.status == 'pending'


def test_featuring_directly_does_not_approve_an_expired_request(
    article, pending, age, client_for, admin_user,
):
    age(pending, days=8)
    patch(client_for(admin_user), article, is_featured=True)
    pending.refresh_from_db()
    assert (pending.status, pending.decided_by) == ('expired', None)
