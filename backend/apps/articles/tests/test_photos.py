"""Biblioteca de fotos da matéria (ADR-062).

As fotos vão junto com o salvar da matéria: `new_photos` leva os arquivos e
`removed_photos`, os ids das que saem. O corpo cita cada uma pelo nome, em
`\\image{…}`. Aqui pela API; a sintaxe está em `test_body_syntax.py`.
"""
from __future__ import annotations

import io
import uuid

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection, transaction
from django.utils import timezone
from PIL import Image

from apps.articles.models import Article, ArticlePhoto

ARTICLES_URL = '/api/v1/articles/'
FIGURE = '\\begin{figure}\n\\image{%s}\n\\caption{Palco. Foto: Agência}\n\\end{figure}'


@pytest.fixture(autouse=True)
def media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


@pytest.fixture
def api(editor_user, authed_client_factory):
    return authed_client_factory(editor_user)


def photo(name='palco.jpg', size=(40, 30), fmt='JPEG', **save):
    buf = io.BytesIO()
    Image.new('RGB', size, color=(20, 90, 76)).save(buf, format=fmt, **save)
    return SimpleUploadedFile(name, buf.getvalue(), content_type=f'image/{fmt.lower()}')


def create(api, **data):
    return api.post(
        ARTICLES_URL, {'title': 'Com fotos', 'status': 'draft', **data}, format='multipart')


def patch(api, article, **data):
    return api.patch(f'{ARTICLES_URL}{article.slug}/', data, format='multipart')


def names(article):
    return [item.name for item in article.photos.all()]


def files(media):
    return sorted(path for path in media.rglob('*') if path.is_file())


@pytest.fixture
def with_photo(api, editor_user, make_article):
    """Matéria com `palco.jpg` na biblioteca e no corpo."""
    def _make(status=Article.Status.PUBLISHED, body=FIGURE % 'palco.jpg'):
        article = make_article(
            editor_user, status=Article.Status.DRAFT, body=body)
        assert patch(api, article, new_photos=[photo()]).status_code == 200
        if status == Article.Status.PUBLISHED:
            Article.objects.filter(pk=article.pk).update(
                status=status, published_at=timezone.now())
        article.refresh_from_db()
        return article
    return _make


# ── Entrada ──────────────────────────────────────────────────────────────────

def test_photos_are_saved_with_the_article_and_come_back_in_the_answer(api):
    resp = create(api, new_photos=[photo('palco.jpg'), photo('público.png', fmt='PNG')])

    assert resp.status_code == 201, resp.content
    article = Article.objects.get()
    assert names(article) == ['palco.jpg', 'público.png']
    first = resp.json()['photos'][0]
    assert first['name'] == 'palco.jpg'
    assert (first['width'], first['height']) == (40, 30)
    assert first['id'] == str(article.photos.first().pk)
    assert first['url'].startswith('http')


def test_detail_shows_the_photos_and_the_list_does_not(api, client, with_photo):
    article = with_photo()
    detail = client.get(f'{ARTICLES_URL}{article.slug}/').json()
    assert [item['name'] for item in detail['photos']] == ['palco.jpg']
    assert 'photos' not in client.get(ARTICLES_URL).json()['results'][0]


def test_the_server_rewrites_the_photo(api, media):
    exif = Image.Exif()
    exif[0x0112] = 6                    # girada 90 graus
    exif[0x010F] = 'Aparelho da autora'
    resp = create(api, new_photos=[photo('deitada.jpg', size=(3200, 1000), exif=exif)])

    assert resp.status_code == 201, resp.content
    [path] = files(media)
    with Image.open(path) as saved:
        assert saved.format == 'WEBP'
        assert saved.size == (500, 1600)
        assert not saved.getexif()
    # O nome que o autor vê continua; o do disco não repete o enviado.
    assert names(Article.objects.get()) == ['deitada.jpg']
    assert 'deitada' not in path.name


def test_small_photo_is_not_enlarged(api, media):
    create(api, new_photos=[photo(size=(40, 30))])
    with Image.open(files(media)[0]) as saved:
        assert saved.size == (40, 30)


def test_article_without_photos_answers_an_empty_list(api):
    assert create(api).json()['photos'] == []


def test_saving_without_photo_fields_keeps_the_library(api, with_photo):
    article = with_photo()
    assert patch(api, article, title='Outro título').status_code == 200
    article.refresh_from_db()
    assert names(article) == ['palco.jpg']


# ── Recusas ──────────────────────────────────────────────────────────────────

def refused(resp):
    assert resp.status_code == 400, resp.content
    assert list(resp.json()) == ['photos']
    return resp.json()['photos']


def test_limit_of_five_photos(api, media):
    assert create(api, new_photos=[photo(f'{n}.jpg') for n in range(5)]).status_code == 201
    article = Article.objects.get()

    sixth = patch(api, article, new_photos=[photo('6.jpg')])
    assert refused(sixth) == ['A matéria aceita até 5 fotos, sem contar a capa.']

    swap = patch(api, article, new_photos=[photo('6.jpg')],
                 removed_photos=[str(article.photos.first().pk)])
    assert swap.status_code == 200, swap.content
    assert names(article) == ['1.jpg', '2.jpg', '3.jpg', '4.jpg', '6.jpg']


def test_wrong_format_is_refused_by_name(api, media):
    gif = io.BytesIO()
    Image.new('P', (4, 4)).save(gif, format='GIF')
    resp = create(api, new_photos=[
        photo('boa.jpg'), SimpleUploadedFile('anima.gif', gif.getvalue(), 'image/gif'),
        SimpleUploadedFile('falsa.jpg', b'<script>', 'image/jpeg'),
    ])
    assert refused(resp) == [
        '“anima.gif”: envie uma imagem JPG, PNG ou WebP.',
        '“falsa.jpg”: envie uma imagem JPG, PNG ou WebP.',
    ]
    assert not Article.objects.exists()
    assert files(media) == []


def test_photo_over_ten_megabytes_is_refused(api):
    big = SimpleUploadedFile('grande.jpg', b'x' * (10 * 1024 * 1024 + 1), 'image/jpeg')
    assert refused(create(api, new_photos=[big])) == [
        '“grande.jpg”: imagem grande demais. O máximo é 10 MB.']


@pytest.mark.parametrize('name', ['a{b}.jpg', 'a\\b$.jpg', 'a“b”.jpg', 'x' * 97 + '.jpg'])
def test_name_that_would_not_fit_the_command_is_refused(api, name):
    [error] = refused(create(api, new_photos=[photo(name)]))
    assert error.endswith(
        'o nome do arquivo aceita até 100 letras, números, espaços, pontos, hífens, '
        'sublinhados e parênteses.')


def test_repeated_name_is_refused(api, with_photo):
    twice = create(api, new_photos=[photo('a.jpg'), photo('a.jpg')])
    assert refused(twice) == ['“a.jpg”: já existe uma foto com esse nome.']
    again = patch(api, with_photo(), new_photos=[photo('palco.jpg')])
    assert refused(again) == ['“palco.jpg”: já existe uma foto com esse nome.']


def test_accents_written_in_two_ways_are_the_same_name(api):
    create(api, new_photos=[photo('pu\u0301blico.jpg')])
    assert names(Article.objects.get()) == ['público.jpg']


# ── Corpo ────────────────────────────────────────────────────────────────────

def test_publishing_with_a_photo_that_is_not_in_the_library_is_refused(api, with_photo):
    article = with_photo(status='draft', body=FIGURE % 'outra.jpg')
    resp = patch(api, article, status='published')
    assert resp.json() == {
        'body': ['Linha 2: a imagem “outra.jpg” não está na biblioteca de mídia']}


def test_photo_sent_in_the_same_request_counts(api, editor_user, make_article):
    article = make_article(editor_user, status='draft', body=FIGURE % 'palco.jpg')
    resp = patch(api, article, status='published', new_photos=[photo()])
    assert resp.status_code == 200, resp.content


def test_photo_in_use_cannot_leave_an_article_that_is_on_air(api, with_photo, media):
    article = with_photo()
    resp = patch(api, article, removed_photos=[str(article.photos.get().pk)])
    assert resp.status_code == 400
    assert resp.json() == {
        'body': ['Linha 2: a imagem “palco.jpg” não está na biblioteca de mídia']}
    assert names(article) == ['palco.jpg']
    assert len(files(media)) == 1


def test_photo_in_use_can_leave_a_draft(api, with_photo):
    article = with_photo(status='draft')
    resp = patch(api, article, removed_photos=[str(article.photos.get().pk)])
    assert resp.status_code == 200, resp.content
    assert resp.json()['photos'] == []


def test_old_broken_link_does_not_block_a_photo_that_nobody_cites(api, with_photo):
    """A regra da matéria no ar (ADR-061) vale também para a biblioteca."""
    article = with_photo(body='Corpo sem foto. \\artigo{saiu-do-ar}{Texto}')
    resp = patch(api, article, removed_photos=[str(article.photos.get().pk)])
    assert resp.status_code == 200, resp.content


# ── Saída ────────────────────────────────────────────────────────────────────

def test_removed_photo_leaves_the_disk(
        api, with_photo, media, django_capture_on_commit_callbacks):
    article = with_photo(status='draft')
    with django_capture_on_commit_callbacks(execute=True):
        patch(api, article, removed_photos=[str(article.photos.get().pk)])
    assert files(media) == []


def test_deleted_article_takes_the_photos_from_the_disk(
        api, with_photo, media, django_capture_on_commit_callbacks):
    article = with_photo()
    with django_capture_on_commit_callbacks(execute=True):
        assert api.delete(f'{ARTICLES_URL}{article.slug}/').status_code == 204
    assert not ArticlePhoto.objects.exists()
    assert files(media) == []


def test_photo_stays_on_the_disk_when_the_transaction_is_undone(
        with_photo, media, django_capture_on_commit_callbacks):
    article = with_photo()
    with django_capture_on_commit_callbacks(execute=True):
        with pytest.raises(RuntimeError), transaction.atomic():
            article.delete()
            raise RuntimeError
    assert len(files(media)) == 1


def test_photo_of_another_article_is_not_removed(api, with_photo):
    article = with_photo()
    resp = create(api, title='Outra', removed_photos=[str(article.photos.get().pk)])
    assert resp.status_code == 201, resp.content
    other = Article.objects.get(title='Outra')
    resp = patch(api, other, removed_photos=[str(article.photos.get().pk), str(uuid.uuid4())])
    assert resp.status_code == 200, resp.content
    assert names(article) == ['palco.jpg']


def test_reader_cannot_send_photos(reader_user, authed_client_factory, with_photo):
    article = with_photo()
    resp = patch(authed_client_factory(reader_user), article, new_photos=[photo('b.jpg')])
    assert resp.status_code == 403
    assert names(article) == ['palco.jpg']


# ── Aviso de matéria editada (ADR-060) ───────────────────────────────────────

def test_swapping_a_photo_in_use_counts_as_an_edit(api, with_photo):
    article = with_photo()
    old = article.photos.get()
    resp = patch(api, article, new_photos=[photo(size=(20, 20))], removed_photos=[str(old.pk)])
    assert resp.status_code == 200, resp.content
    article.refresh_from_db()
    assert article.photos.get().width == 20
    assert article.edited_at is not None


def test_photo_that_the_reader_does_not_see_is_not_an_edit(api, with_photo):
    article = with_photo()
    assert patch(api, article, new_photos=[photo('sobra.jpg')]).status_code == 200
    article.refresh_from_db()
    assert article.edited_at is None


@pytest.mark.django_db
def test_the_unique_name_is_the_only_index_on_the_article():
    """O índice do nome único já começa por `article_id`; outro só dele seria
    repetido, o defeito que o item C1 do modelo de dados tira das outras tabelas."""
    with connection.cursor() as cursor:
        constraints = connection.introspection.get_constraints(cursor, 'article_photos')

    indexed = [c['columns'] for c in constraints.values()
               if (c['index'] or c['unique']) and c['columns'][0] == 'article_id']
    assert indexed == [['article_id', 'name']]
