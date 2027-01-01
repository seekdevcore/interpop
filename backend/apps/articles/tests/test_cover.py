"""Capa da matéria: o servidor regrava o arquivo antes de guardar (ADR-062).

Vale na API e no admin. O que cada situação exige está em `test_publish_rules.py`.
"""
from __future__ import annotations

import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image, ImageCms

from apps.articles.models import Article

from .test_admin import _save_through_admin, _submit

ARTICLES_URL = '/api/v1/articles/'
AUTHOR = b'Maria da Silva'
FORMAT = 'Envie uma imagem JPG, PNG ou WebP.'
SIZE = 'Imagem grande demais. O máximo é 10 MB.'


@pytest.fixture
def api(editor_user, authed_client_factory):
    return authed_client_factory(editor_user)


def image(name='capa.jpg', size=(40, 30), fmt='JPEG', mode='RGB', color=None, **save):
    buf = io.BytesIO()
    Image.new(mode, size, color=color or (20, 90, 76)).save(buf, format=fmt, **save)
    return SimpleUploadedFile(name, buf.getvalue(), content_type=f'image/{fmt.lower()}')


def from_camera(name='maria-em-casa.jpg', size=(3840, 1200)):
    """Foto deitada no arquivo, com dono, aparelho e lugar em cada tipo de metadado."""
    exif = Image.Exif()
    exif[0x0112] = 6                    # girada 90 graus
    exif[0x010F] = 'Aparelho'
    exif[0x013B] = AUTHOR.decode()
    exif.get_ifd(0x8825).update({1: 'S', 2: (8.0, 3.0, 0.0), 3: 'W', 4: (34.0, 52.0, 0.0)})
    upload = image(
        name, size, exif=exif, comment=AUTHOR, xmp=b'<x:xmpmeta>' + AUTHOR + b'</x:xmpmeta>')
    with Image.open(io.BytesIO(upload.read())) as sent:
        assert sent.getexif().get_ifd(0x8825)[2] == (8.0, 3.0, 0.0)
        assert AUTHOR in sent.info['comment']
        assert AUTHOR in sent.info['xmp']
    upload.seek(0)
    return upload


def too_big():
    upload = image()
    return SimpleUploadedFile(
        'grande.jpg', upload.read().ljust(10 * 1024 * 1024 + 1, b'\0'), 'image/jpeg')


def create(api, cover):
    return api.post(
        ARTICLES_URL, {'title': 'Com capa', 'status': 'draft', 'cover_image': cover},
        format='multipart')


def covers(media):
    return sorted(path for path in media.rglob('*') if path.is_file())


def assert_clean(path, size):
    assert path.suffix == '.jpg'
    assert 'maria' not in path.name
    raw = path.read_bytes()
    assert AUTHOR not in raw
    with Image.open(io.BytesIO(raw)) as saved:
        # JPEG: o Outlook não mostra WebP, e a capa vai no e-mail semanal.
        assert saved.format == 'JPEG'
        assert saved.size == size
        assert not saved.getexif()
        assert not {'exif', 'xmp', 'comment'} & set(saved.info)


# ── API ──────────────────────────────────────────────────────────────────────

def test_cover_loses_the_camera_data(api, media):
    resp = create(api, from_camera())
    assert resp.status_code == 201, resp.content
    [path] = covers(media)
    assert_clean(path, (600, 1920))
    assert resp.json()['cover_image'].endswith(path.name)


def test_new_cover_of_a_saved_article_loses_the_camera_data_too(
    api, media, editor_user, make_article,
):
    article = make_article(editor_user)
    resp = api.patch(
        f'{ARTICLES_URL}{article.slug}/', {'cover_image': from_camera()}, format='multipart')
    assert resp.status_code == 200, resp.content
    [path] = covers(media)
    assert_clean(path, (600, 1920))


def test_small_cover_is_not_enlarged(api, media):
    create(api, image(size=(40, 30)))
    with Image.open(covers(media)[0]) as saved:
        assert saved.size == (40, 30)


@pytest.mark.parametrize('fmt', ['PNG', 'WEBP'])
def test_transparent_cover_gets_a_white_background(api, media, fmt):
    create(api, image(f'logo.{fmt.lower()}', fmt=fmt, mode='RGBA', color=(0, 0, 0, 0)))
    with Image.open(covers(media)[0]) as saved:
        assert saved.format == 'JPEG'
        assert saved.getpixel((20, 15)) == (255, 255, 255)


def test_phone_photo_with_a_second_image_inside_is_accepted(api, media):
    """Celular guarda o mapa de brilho ou a profundidade como segunda imagem do JPEG."""
    second = Image.new('RGB', (20, 15))
    upload = image(size=(7680, 2400), fmt='MPO', save_all=True, append_images=[second])
    with Image.open(io.BytesIO(upload.read())) as sent:
        assert sent.format == 'MPO'
    upload.seek(0)
    resp = create(api, upload)
    assert resp.status_code == 201, resp.content
    with Image.open(covers(media)[0]) as saved:
        assert (saved.format, saved.size) == ('JPEG', (1920, 600))


def test_color_profile_stays_only_when_it_fits_the_saved_file(api, media):
    """Sem o perfil a foto em Display P3 perde cor; com o de impressão (CMYK) num
    arquivo RGB, cada programa mostra uma cor."""
    rgb = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
    cmyk = rgb[:16] + b'CMYK' + rgb[20:]
    create(api, image(icc_profile=rgb))
    with Image.open(covers(media)[0]) as saved:
        assert saved.info['icc_profile'] == rgb

    covers(media)[0].unlink()
    create(api, image(mode='CMYK', color=(0, 0, 0, 0), icc_profile=cmyk))
    with Image.open(covers(media)[0]) as saved:
        assert saved.mode == 'RGB'
        assert 'icc_profile' not in saved.info


@pytest.mark.parametrize('upload, message', [
    (lambda: image('anima.gif', fmt='GIF'), FORMAT),
    (too_big, SIZE),
], ids=['gif', 'mais de 10 MB'])
def test_refused_cover_changes_nothing(
    api, media, editor_user, make_article, upload, message,
):
    article = make_article(editor_user)
    resp = api.patch(
        f'{ARTICLES_URL}{article.slug}/', {'title': 'Outro', 'cover_image': upload()},
        format='multipart')
    assert resp.status_code == 400
    assert resp.json() == {'cover_image': [message]}
    article.refresh_from_db()
    assert (article.title, article.cover_image.name) == ('Test Article', 'covers/teste.png')
    assert covers(media) == []


# ── Admin ────────────────────────────────────────────────────────────────────

def test_admin_cover_loses_the_camera_data(category, superuser, media):
    _save_through_admin(
        superuser, _submit(category, superuser, files={'cover_image': from_camera()}))
    [path] = covers(media)
    assert_clean(path, (600, 1920))


def test_admin_keeps_the_same_file_when_the_cover_does_not_change(
    category, superuser, make_article, media,
):
    article = make_article(superuser)
    saved = _save_through_admin(
        superuser, _submit(category, superuser, article, title='Outro', status='published'))
    assert (saved.title, saved.cover_image.name) == ('Outro', 'covers/teste.png')
    assert covers(media) == []


def test_admin_still_removes_the_cover_of_a_draft(category, superuser, make_article):
    article = make_article(superuser, status=Article.Status.DRAFT)
    form = _submit(category, superuser, article, **{'cover_image-clear': 'on'})
    assert not _save_through_admin(superuser, form).cover_image


@pytest.mark.parametrize('upload, message', [
    (lambda: image('anima.gif', fmt='GIF'), FORMAT),
    (too_big, SIZE),
], ids=['gif', 'mais de 10 MB'])
def test_admin_shows_the_refusal_in_the_field(category, superuser, upload, message):
    form = _submit(category, superuser, files={'cover_image': upload()}, status='published')
    assert form.errors == {'cover_image': [message]}
