"""Tests do ArticleAdmin (apps/articles/admin.py).

Fix OPS-1 (CONCERNS / F-10 CA): ao publicar um Article via Django admin,
`published_at` ficava `None` quando o editor não preenchia manualmente o
campo (ele é `null=True, blank=True`). Consequência:
- ordering `-published_at` jogava artigos para o fim da lista
- `published_at|date` no template renderizava string vazia
- ranking de busca (SearchView) caía no fallback `-created_at`

A correção é setar `published_at = timezone.now()` em `save_model` quando
o status é `PUBLISHED` E o campo ainda está vazio. NÃO sobrescreve valor
existente (ex.: editor agendou ou está re-editando artigo já publicado).
"""
from __future__ import annotations

import pytest
from django.contrib.admin.sites import AdminSite
from django.contrib.messages.storage.fallback import FallbackStorage
from django.test import RequestFactory
from django.urls import reverse
from django.utils import timezone

from apps.articles.admin import ArticleAdmin
from apps.articles.models import Article, Category


@pytest.fixture
def category(db):
    obj, _ = Category.objects.get_or_create(
        slug='test-admin', defaults={'name': 'Test Admin'},
    )
    return obj


@pytest.fixture
def editor(db):
    from django.contrib.auth import get_user_model
    User = get_user_model()
    return User.objects.create_user(
        username='editor.admin',
        email='editor@admin.test',
        password='S3nh@Forte!2026',
        role='editor',
    )


def _admin_request(user):
    factory = RequestFactory()
    request = factory.post('/admin/articles/article/add/')
    request.user = user
    request.session = {}
    request._messages = FallbackStorage(request)
    return request


def _make_article_admin(category, editor, **fields):
    """Cria Article sem salvar (admin.save_model fará isso)."""
    defaults = dict(
        title='Test article',
        slug='test-article-ops1',
        excerpt='Excerpt',
        body='Body',
        author=editor,
        category=category,
        status=Article.Status.DRAFT,
    )
    defaults.update(fields)
    return Article(**defaults)


def test_save_model_sets_published_at_when_transitioning_to_published(
    category, editor,
):
    """Status=PUBLISHED + published_at=None → admin seta now() automaticamente."""
    admin = ArticleAdmin(Article, AdminSite())
    article = _make_article_admin(
        category, editor, status=Article.Status.PUBLISHED, published_at=None,
    )

    before = timezone.now()
    admin.save_model(_admin_request(editor), article, form=None, change=False)
    after = timezone.now()

    article.refresh_from_db()
    assert article.published_at is not None, 'published_at deveria estar setado'
    assert before <= article.published_at <= after, (
        f'published_at fora da janela do save_model: {article.published_at}'
    )


def test_save_model_keeps_draft_published_at_null(category, editor):
    """Status=DRAFT NÃO seta published_at — só publica timestamp ao publicar."""
    admin = ArticleAdmin(Article, AdminSite())
    article = _make_article_admin(
        category, editor, status=Article.Status.DRAFT, published_at=None,
    )

    admin.save_model(_admin_request(editor), article, form=None, change=False)

    article.refresh_from_db()
    assert article.published_at is None, (
        f'DRAFT não deve ter published_at: {article.published_at}'
    )


def test_save_model_preserves_existing_published_at(category, editor):
    """Se editor já definiu published_at (ex.: agendou ou está editando
    artigo antigo), NÃO sobrescrever — respeita decisão do editor."""
    admin = ArticleAdmin(Article, AdminSite())
    scheduled = timezone.now() - timezone.timedelta(days=7)
    article = _make_article_admin(
        category, editor,
        status=Article.Status.PUBLISHED,
        published_at=scheduled,
    )

    admin.save_model(_admin_request(editor), article, form=None, change=False)

    article.refresh_from_db()
    # Mesmo timestamp (microssegundos podem perder precisão no DB, mas data
    # idêntica é o que importa).
    assert article.published_at is not None
    assert abs((article.published_at - scheduled).total_seconds()) < 1, (
        f'published_at deveria permanecer {scheduled}, virou {article.published_at}'
    )


# ── Republicação e edição pelo admin (ADR-060) ───────────────────────────────


def _published_last_week(category, editor):
    article = _make_article_admin(
        category, editor, status=Article.Status.PUBLISHED,
        published_at=timezone.now() - timezone.timedelta(days=7),
    )
    article.save()
    return article


def _save(article, editor):
    ArticleAdmin(Article, AdminSite()).save_model(
        _admin_request(editor), article, form=None, change=True,
    )
    article.refresh_from_db()


def test_republishing_in_the_admin_keeps_the_original_date(category, editor):
    article = _published_last_week(category, editor)
    original = article.published_at

    article.status = Article.Status.DRAFT
    _save(article, editor)
    article.status = Article.Status.PUBLISHED
    _save(article, editor)

    assert article.published_at == original
    assert article.republished_at is not None
    assert article.edited_at is None


def test_editing_in_the_admin_marks_the_edition(category, editor):
    article = _published_last_week(category, editor)
    article.body = 'Outro corpo'
    _save(article, editor)
    assert article.edited_at is not None


def test_mark_cleared_in_the_admin_stays_cleared(category, editor):
    """Correção de vírgula não precisa de aviso: o editor apaga a data à mão."""
    article = _published_last_week(category, editor)
    article.body = 'Outro corpo'
    _save(article, editor)
    article.edited_at = None
    _save(article, editor)
    assert article.edited_at is None


# ── A mesma validação da API (ADR-061) ───────────────────────────────────────


def _submit(default_category, editor, instance=None, files=None, **data):
    """Envia o formulário do admin, com os campos que o site usa."""
    request = _admin_request(editor)
    admin = ArticleAdmin(Article, AdminSite())
    form_class = admin.get_form(request, instance, change=instance is not None)
    values = {
        'title': 'Título', 'slug': 'titulo', 'excerpt': 'Resumo.', 'body': 'Corpo.',
        'cover_caption': 'Foto: X', 'category': default_category.pk, 'author': editor.pk,
        'status': 'draft',
    }
    return form_class({**values, **data}, files, instance=instance)


def test_admin_saves_a_draft_with_only_the_title(category, superuser):
    form = _submit(
        category, superuser, excerpt='', body='', cover_caption='', category='',
    )
    assert form.is_valid(), form.errors


def test_admin_refuses_to_publish_an_incomplete_article(category, superuser):
    form = _submit(
        category, superuser, status='published',
        excerpt='', body='\\textbf{a', cover_caption='', category='',
    )
    assert form.errors == {
        'excerpt': ['O resumo é obrigatório.'],
        'body': ['Linha 1: falta fechar a chave de \\textbf{'],
        'category': ['A categoria é obrigatória.'],
        'cover_image': ['A imagem de capa é obrigatória.'],
        'cover_caption': ['A legenda da capa é obrigatória (ex.: "Foto: Agência").'],
    }


def test_admin_publishes_a_complete_article(category, superuser, tiny_image):
    form = _submit(category, superuser, files={'cover_image': tiny_image}, status='published')
    assert form.is_valid(), form.errors


def test_admin_has_the_same_limits(category, superuser):
    assert _submit(category, superuser, title='a' * 120, excerpt='b' * 240).is_valid()
    form = _submit(category, superuser, title='a' * 121, excerpt='b' * 241)
    assert form.errors == {
        'title': ['O título aceita até 120 caracteres.'],
        'excerpt': ['O resumo aceita até 240 caracteres.'],
    }


def test_admin_keeps_the_body_as_typed(category, superuser):
    form = _submit(category, superuser, body='\n\n  Corpo.')
    assert form.is_valid()
    assert form.cleaned_data['body'] == '\n\n  Corpo.'


def test_admin_rechecks_the_body_only_when_it_changed(category, superuser):
    body = 'Um.\n\n\\artigo{apagada}{leia}'
    article = _make_article_admin(
        category, superuser, status='published', slug='titulo', body=body,
        cover_image='covers/teste.png', cover_caption='Foto: X',
    )
    article.save()

    same = _submit(
        category, superuser, article, status='published', title='Corrigido',
        body=body.replace('\n', '\r\n'),
    )
    assert same.is_valid(), same.errors

    changed = _submit(
        category, superuser, Article.objects.get(), status='published', body=f'{body}!',
    )
    assert list(changed.errors) == ['body']


def _save_through_admin(superuser, form):
    """Grava como a tela do admin grava: valida o formulário e chama o save_model."""
    assert form.is_valid(), form.errors
    article = form.save(commit=False)
    ArticleAdmin(Article, AdminSite()).save_model(
        _admin_request(superuser), article, form, change=True,
    )
    article.refresh_from_db()
    return article


def _provisional_draft(category, superuser):
    article = _make_article_admin(
        category, superuser, title='Provisório', slug='provisorio',
        cover_image='covers/teste.png', cover_caption='Foto: X',
    )
    article.save()
    return article


def test_admin_remakes_the_address_at_the_first_publication(category, superuser):
    form = _submit(
        category, superuser, _provisional_draft(category, superuser),
        status='published', title='Definitivo', slug='provisorio',
    )
    assert _save_through_admin(superuser, form).slug == 'definitivo'


def test_admin_keeps_the_address_typed_while_publishing(category, superuser):
    form = _submit(
        category, superuser, _provisional_draft(category, superuser),
        status='published', title='Definitivo', slug='escolhido',
    )
    assert _save_through_admin(superuser, form).slug == 'escolhido'


def test_admin_page_opens_with_the_form(client, superuser):
    client.force_login(superuser)
    response = client.get(reverse('admin:articles_article_add'))
    assert response.status_code == 200
    assert 'maxlength="120"' in response.content.decode()


# ── Versão, histórico e destaque (ADR-052) ───────────────────────────────────


@pytest.fixture
def on_air(make_article, superuser):
    return make_article(
        superuser, title='No ar', published_at=timezone.now() - timezone.timedelta(days=1))


def _page_data(client, article, **changes):
    """O que a página de edição envia: o que ela mostrou, com as mudanças de quem edita."""
    page = client.get(reverse('admin:articles_article_change', args=[article.pk]))
    assert page.status_code == 200
    form = page.context['adminform'].form
    shown = {name: form[name].value() for name in form.fields}
    data = {
        name: value for name, value in shown.items()
        if name != 'cover_image' and value not in (None, False)
    }
    for name in ('published_at', 'republished_at', 'edited_at'):
        value = data.pop(name, None)
        if value:
            value = timezone.localtime(value)
            data |= {f'{name}_0': f'{value:%d/%m/%Y}', f'{name}_1': f'{value:%H:%M:%S}'}
    return {**data, **changes}


def _post(client, article, data):
    return client.post(reverse('admin:articles_article_change', args=[article.pk]), data)


def test_saving_in_the_admin_raises_the_version_and_keeps_the_text(
    client, superuser, on_air,
):
    client.force_login(superuser)
    response = _post(client, on_air, _page_data(client, on_air, body='Outro corpo'))

    assert response.status_code == 302, response.context['adminform'].form.errors
    on_air.refresh_from_db()
    assert (on_air.version, on_air.body) == (2, 'Outro corpo')
    (line,) = on_air.versions.all()
    assert (line.status, line.base_version, line.body, line.author) == (
        'applied', 1, 'Outro corpo', superuser)


def test_old_admin_page_does_not_overwrite_the_article(client, superuser, on_air):
    client.force_login(superuser)
    old_page = _page_data(client, on_air, body='Da página velha')
    assert _post(client, on_air, _page_data(client, on_air, body='Do outro')).status_code == 302

    response = _post(client, on_air, old_page)

    assert response.status_code == 200
    (message,) = response.context['adminform'].form.non_field_errors()
    assert message.startswith('Esta matéria mudou desde que você a abriu.')
    on_air.refresh_from_db()
    assert (on_air.version, on_air.body) == (2, 'Do outro')


def test_saving_in_the_admin_outdates_the_proposal(client, superuser, on_air, propose):
    assert propose(on_air).status_code == 201
    client.force_login(superuser)
    _post(client, on_air, _page_data(client, on_air, title='Do admin'))
    assert on_air.versions.get(title='Título proposto').status == 'outdated'


def test_only_who_reviews_features_in_the_admin(client, superuser, on_air, allow):
    client.force_login(superuser)
    allow(superuser.role, 'articles.review', allowed=False)
    data = _page_data(client, on_air, is_featured='on')
    assert _post(client, on_air, data).status_code == 302
    on_air.refresh_from_db()
    assert not on_air.is_featured

    allow(superuser.role, 'articles.review')
    data = _page_data(client, on_air, is_featured='on')
    assert _post(client, on_air, data).status_code == 302
    on_air.refresh_from_db()
    assert on_air.is_featured
