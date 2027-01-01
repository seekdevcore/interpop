"""Fixtures dos testes de matéria. Um arquivo pode redefinir a que precisar."""
from __future__ import annotations

import io
from datetime import timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from apps.articles.models import Article, Category
from apps.users.models import RolePermission


@pytest.fixture(autouse=True)
def media(settings, tmp_path):
    """Nenhum teste de matéria grava no `media/` de quem desenvolve."""
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture
def category(db):
    """get_or_create porque data migration pode já ter populado as
    categorias canônicas (Cinema, Música, etc.)."""
    obj, _ = Category.objects.get_or_create(
        slug='test-cinema', defaults={'name': 'Test Cinema'},
    )
    return obj


@pytest.fixture
def superuser(db, django_user_model):
    return django_user_model.objects.create_superuser(
        username='raiz', email='raiz@admin.test', password='S3nh@Forte!2026',
    )


@pytest.fixture
def make_article(db, category):
    """Grava uma matéria completa, pronta para publicar. Campo passado pelo teste
    troca o padrão, inclusive para deixar vazio."""
    def _make(author, status=Article.Status.PUBLISHED, title='Test Article', **kw):
        fields = {
            'category': category,
            'slug': f"{title.lower().replace(' ', '-')}-{author.pk.hex[:6]}",
            'excerpt': 'A short excerpt for testing purposes.',
            'body': 'Body content used in tests, long enough to be plausible.',
            'cover_image': 'covers/teste.png',
            'cover_caption': 'Foto: Teste',
            **kw,
        }
        return Article.objects.create(author=author, title=title, status=status, **fields)
    return _make


@pytest.fixture
def tiny_image():
    """PNG válido: o ImageField abre o arquivo com o Pillow."""
    buf = io.BytesIO()
    Image.new('RGB', (16, 9), color=(20, 20, 76)).save(buf, format='PNG')
    return SimpleUploadedFile('cover.png', buf.getvalue(), content_type='image/png')


# ── Aprovações editoriais (ADR-052) ──────────────────────────────────────────

API = '/api/v1'


@pytest.fixture
def client_for():
    """Um cliente por pessoa: `authed_client_factory` reusa o mesmo, e aqui o teste
    precisa de quem pede e de quem decide."""
    def _make(user=None):
        client = APIClient()
        if user is not None:
            client.force_authenticate(user)
        return client
    return _make


@pytest.fixture
def colleague(db, django_user_model):
    """Outro editor, que não é o autor da matéria."""
    return django_user_model.objects.create_user(
        username='colega', email='colega@interpop.test', password=None,
        first_name='Colega', last_name='Teste', role='editor',
    )


@pytest.fixture
def allow(db):
    """`allow('editor', 'articles.review')` liga; com `allowed=False`, desliga."""
    def _set(role, *codes, allowed=True):
        for code in codes:
            RolePermission.objects.update_or_create(
                role=role, permission=code, defaults={'allowed': allowed},
            )
    return _set


@pytest.fixture
def article(make_article, editor_user):
    """Matéria no ar, do editor."""
    return make_article(
        editor_user, title='No ar', published_at=timezone.now() - timedelta(days=1))


@pytest.fixture
def propose(client_for, colleague):
    """Envia uma proposta pela API; sem nada, muda só o título."""
    def _send(article, by=None, **data):
        article.refresh_from_db()
        return client_for(by or colleague).post(
            f'{API}/articles/{article.slug}/proposals/',
            {'version': article.version, **(data or {'title': 'Título proposto'})},
            format='json',
        )
    return _send


@pytest.fixture
def ask_feature(client_for):
    """O autor pede o destaque pela API."""
    def _send(article, by=None):
        return client_for(by or article.author).post(
            f'{API}/articles/{article.slug}/feature-request/')
    return _send


@pytest.fixture
def decide(client_for, admin_user):
    """`decide('article-versions', id, 'approve')`, pelo admin se ninguém for dito."""
    def _send(kind, pk, verb, by=None, **data):
        return client_for(by or admin_user).post(
            f'{API}/{kind}/{pk}/{verb}/', data, format='json')
    return _send
