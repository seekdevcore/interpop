"""Fixtures dos testes de matéria. Um arquivo pode redefinir a que precisar."""
from __future__ import annotations

import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.articles.models import Article, Category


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
