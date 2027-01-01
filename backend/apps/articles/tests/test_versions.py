"""O número da versão, a trava ao salvar e o histórico (ADR-052, itens 7 a 14)."""
from __future__ import annotations

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.articles.models import Article, ArticleVersion, Category

from .conftest import API


@pytest.fixture
def patch(client_for, admin_user):
    def _send(article, **data):
        resp = client_for(admin_user).patch(
            f'{API}/articles/{article.slug}/', data, format='multipart')
        article.refresh_from_db()
        return resp
    return _send


@pytest.fixture
def photo(tiny_image):
    return SimpleUploadedFile('foto.png', tiny_image.read(), content_type='image/png')


def lines():
    return list(ArticleVersion.objects.order_by('created_at').values_list(
        'status', 'base_version'))


# ── O que sobe o número ──────────────────────────────────────────────────────

@pytest.mark.parametrize('change', [
    {'title': 'Outro'}, {'excerpt': 'Outro.'}, {'body': 'Outro.'},
    {'cover_caption': 'Foto: Outra'}, {'status': 'draft'},
])
def test_content_and_status_raise_the_version(change, article, patch):
    assert patch(article, **change).json()['version'] == 2
    assert article.version == 2


def test_category_raises_the_version(article, patch):
    other = Category.objects.exclude(pk=article.category_id).first()
    patch(article, category_id=other.pk)
    assert article.version == 2


def test_cover_and_photos_raise_the_version(article, patch, photo, tiny_image):
    tiny_image.seek(0)
    patch(article, cover_image=tiny_image)
    assert article.version == 2
    patch(article, new_photos=[photo])
    assert article.version == 3
    patch(article, removed_photos=[str(article.photos.get().pk)])
    assert article.version == 4


def test_featuring_reading_and_saving_the_same_do_not(article, patch, client_for):
    patch(article, is_featured='true')
    client_for().post(f'{API}/articles/{article.slug}/view/')
    patch(article, title=article.title, body=f'{article.body}\r\n',
          cover_caption=article.cover_caption, excerpt=article.excerpt)
    article.refresh_from_db()
    assert (article.is_featured, article.view_count, article.version) == (True, 1, 1)


def test_the_detail_brings_the_version(article, client_for):
    url = f'{API}/articles/{article.slug}/'
    assert client_for().get(url).json()['version'] == 1


def test_a_new_article_is_born_at_version_1(client_for, editor_user):
    resp = client_for(editor_user).post(
        f'{API}/articles/', {'title': 'Nova', 'version': 7}, format='json')
    assert (resp.status_code, resp.json()['version']) == (201, 1)


# ── Salvar com a tela velha ──────────────────────────────────────────────────

def test_saving_from_an_old_screen_changes_nothing(article, patch):
    assert patch(article, title='Aprovado').status_code == 200

    resp = patch(article, title='Da tela velha', version=1)

    assert resp.status_code == 409
    assert 'mudou' in resp.json()['detail']
    assert (article.title, article.version) == ('Aprovado', 2)


def test_the_old_screen_is_told_before_the_content_errors(article, patch):
    patch(article, title='Aprovado')
    assert patch(article, body='\\textbf{', version=1).status_code == 409


def test_saving_with_the_version_just_opened(article, patch):
    assert patch(article, title='Um', version=1).json()['version'] == 2
    assert patch(article, title='Dois', version=2).json()['version'] == 3


def test_without_the_version_the_api_still_saves(article, patch):
    patch(article, title='Um')
    assert patch(article, title='Dois').status_code == 200


def test_article_that_changes_during_the_save_is_not_overwritten(
    article, patch, monkeypatch,
):
    """Entre ler a matéria e travar a linha, outra pessoa gravou."""
    from apps.articles import serializers

    def and_someone_else_saves(*args):
        Article.objects.filter(pk=article.pk).update(title='Da outra pessoa', version=2)
        return {}

    monkeypatch.setattr(serializers, 'article_errors', and_someone_else_saves)
    assert patch(article, title='Meu').status_code == 409
    assert article.title == 'Da outra pessoa'


# ── O que entra no histórico ─────────────────────────────────────────────────

def test_drafts_leave_no_history(make_article, editor_user, patch):
    draft = make_article(editor_user, status='draft')
    patch(draft, title='Outro', body='Outro corpo.')
    assert lines() == []


def test_publishing_editing_and_republishing_are_recorded(
    make_article, editor_user, admin_user, patch,
):
    article = make_article(editor_user, status='draft')
    patch(article, status='published')                  # 1 → 2
    patch(article, body='Corpo corrigido.')             # 2 → 3
    patch(article, status='draft')                      # 3 → 4, sem linha
    patch(article, title='Mexido fora do ar')           # 4 → 5, sem linha
    patch(article, status='published')                  # 5 → 6
    assert lines() == [('applied', 1), ('applied', 2), ('applied', 5)]

    last = ArticleVersion.objects.order_by('created_at').last()
    assert (last.title, last.body, last.excerpt, last.category, last.cover_caption) == (
        'Mexido fora do ar', 'Corpo corrigido.', article.excerpt, article.category,
        article.cover_caption,
    )
    assert last.author == admin_user


def test_article_created_on_air_is_recorded(
    client_for, editor_user, category, tiny_image,
):
    resp = client_for(editor_user).post(f'{API}/articles/', {
        'title': 'Direto', 'excerpt': 'Resumo.', 'body': 'Corpo.', 'status': 'published',
        'category_id': category.pk, 'cover_image': tiny_image, 'cover_caption': 'Foto: X',
    }, format='multipart')
    assert resp.status_code == 201, resp.content
    assert lines() == [('applied', 1)]


def test_what_is_not_text_leaves_no_line(article, patch, tiny_image):
    patch(article, cover_image=tiny_image)
    patch(article, is_featured='true')
    patch(article, title=article.title)
    assert lines() == []


# ── A leitura ────────────────────────────────────────────────────────────────

def test_history_lists_the_newest_first_without_the_texts(
    article, patch, propose, client_for, editor_user, admin_user, colleague,
):
    patch(article, body='Corpo corrigido.')
    propose(article, title='Título proposto')
    history = client_for(editor_user).get(f'{API}/articles/{article.slug}/history/').json()

    assert history['version'] == 2
    assert [
        (v['status'], v['base_version'], v['author']['id']) for v in history['versions']
    ] == [('pending', 2, str(colleague.pk)), ('applied', 1, str(admin_user.pk))]
    assert 'body' not in history['versions'][0]
    assert 'email' not in history['versions'][0]['author']


def test_history_is_read_in_a_fixed_number_of_queries(
    article, patch, client_for, editor_user, django_assert_max_num_queries,
):
    for number in range(6):
        patch(article, title=f'Título {number}')
    client = client_for(editor_user)
    with django_assert_max_num_queries(5):
        client.get(f'{API}/articles/{article.slug}/history/')


def _texts(client, version):
    data = client.get(f'{API}/article-versions/{version.pk}/').json()
    return [data[side] and data[side]['title'] for side in ('before', 'after')]


def test_a_version_shows_what_was_on_air_before_it(
    make_article, editor_user, patch, client_for,
):
    article = make_article(editor_user, status='draft', title='Um')
    patch(article, status='published')
    patch(article, title='Dois')
    patch(article, title='Três')
    first, second, third = ArticleVersion.objects.order_by('created_at')
    client = client_for(editor_user)
    assert _texts(client, first) == [None, 'Um']
    assert _texts(client, second) == ['Um', 'Dois']
    assert _texts(client, third) == ['Dois', 'Três']


def test_a_version_brings_the_five_fields(article, propose, client_for, editor_user):
    propose(article, body='Corpo novo.')
    version = ArticleVersion.objects.get()
    data = client_for(editor_user).get(f'{API}/article-versions/{version.pk}/').json()
    common = {
        'title': 'No ar', 'excerpt': article.excerpt, 'cover_caption': 'Foto: Teste',
        'category': {'id': article.category_id, 'name': 'Test Cinema', 'slug': 'test-cinema'},
    }
    assert data['before'] == {**common, 'body': article.body}
    assert data['after'] == {**common, 'body': 'Corpo novo.'}
