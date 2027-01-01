"""
Foto de perfil via PATCH /api/v1/auth/me/ (multipart).

Regras (ver apps/users/avatar.py e apps/images.py):
- aceita JPG, PNG e WebP de até 15 MB;
- recusa imagem acima de 50 megapixels (bomba de descompressão: um PNG
  pequeno pode virar gigabytes de RAM ao abrir);
- o servidor não guarda o arquivo como veio: aplica a rotação do EXIF,
  reduz para no máximo 512 px, salva em WebP e descarta os metadados (GPS,
  aparelho, autor);
- o nome guardado é aleatório e não repete o nome enviado;
- trocar a foto apaga o arquivo anterior.
"""
from __future__ import annotations

import io
import struct
import zlib
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image, ImageCms
from rest_framework import serializers

from apps.images import MSG_FORMATO, MSG_ILEGIVEL
from apps.users.avatar import process_avatar

ME_URL = '/api/v1/auth/me/'
MB = 1024 * 1024

CONTENT_TYPES = {
    'JPEG': 'image/jpeg',
    'PNG': 'image/png',
    'WEBP': 'image/webp',
    'GIF': 'image/gif',
}


@pytest.fixture(autouse=True)
def media_tmp(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    return tmp_path


def _image_bytes(size=(800, 600), fmt='JPEG', mode='RGB', color=(200, 30, 30), **save):
    buf = io.BytesIO()
    Image.new(mode, size, color).save(buf, format=fmt, **save)
    return buf.getvalue()


def _upload(content: bytes, name='foto.jpg', fmt='JPEG'):
    return SimpleUploadedFile(name, content, content_type=CONTENT_TYPES[fmt])


def _patch(api, **data):
    return api.patch(ME_URL, data, format='multipart')


def _stored(user) -> Image.Image:
    user.refresh_from_db()
    assert user.avatar, 'o avatar deveria ter sido salvo'
    return Image.open(user.avatar.path)


@pytest.mark.django_db
def test_foto_vira_webp_de_ate_512px(reader_user, authed_client_factory):
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(_image_bytes(size=(2000, 1500))))

    assert resp.status_code == 200, resp.content
    assert resp.json()['avatar'].endswith('.webp')
    img = _stored(reader_user)
    assert img.format == 'WEBP'
    assert img.size == (512, 384)  # proporção mantida, lado maior em 512


@pytest.mark.django_db
def test_foto_de_celular_em_pe_fica_em_pe(reader_user, authed_client_factory):
    # Câmeras gravam a foto deitada e marcam a rotação no EXIF (Orientation 6
    # = girar 90°). Sem aplicar, a foto aparece de lado.
    exif = Image.Exif()
    exif[0x0112] = 6
    content = _image_bytes(size=(600, 300), exif=exif.tobytes())

    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content))

    assert resp.status_code == 200, resp.content
    assert _stored(reader_user).size == (256, 512)


@pytest.mark.django_db
def test_metadados_da_foto_sao_descartados(reader_user, authed_client_factory):
    exif = Image.Exif()
    exif[0x010F] = 'Fabricante'  # Make
    exif[0x0110] = 'Modelo X'    # Model
    exif[0x013B] = 'Ana Souza'   # Artist
    content = _image_bytes(exif=exif.tobytes())
    assert Image.open(io.BytesIO(content)).getexif(), 'a entrada deveria ter EXIF'

    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content))

    assert resp.status_code == 200, resp.content
    img = _stored(reader_user)
    assert not img.getexif()
    assert 'exif' not in img.info
    assert 'xmp' not in img.info


@pytest.mark.django_db
def test_png_transparente_mantem_transparencia(reader_user, authed_client_factory):
    content = _image_bytes(fmt='PNG', mode='RGBA', color=(0, 0, 0, 0))
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content, name='logo.png', fmt='PNG'))

    assert resp.status_code == 200, resp.content
    assert _stored(reader_user).mode == 'RGBA'


@pytest.mark.django_db
def test_nome_guardado_nao_repete_o_nome_enviado(reader_user, authed_client_factory):
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(_image_bytes(), name='maria-silva-em-casa.jpg'))

    assert resp.status_code == 200, resp.content
    reader_user.refresh_from_db()
    assert 'maria' not in reader_user.avatar.name
    assert reader_user.avatar.name.startswith('avatars/')
    assert reader_user.avatar.name.endswith('.webp')


@pytest.mark.django_db
def test_aceita_ate_15_mb(reader_user, authed_client_factory):
    # JPEG válido + bytes depois do fim da imagem: o decodificador ignora o
    # resto, e o arquivo fica com exatamente 15 MB.
    jpeg = _image_bytes()
    content = jpeg + b'\0' * (15 * MB - len(jpeg))
    assert len(content) == 15 * MB

    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content))
    assert resp.status_code == 200, resp.content


@pytest.mark.django_db
def test_recusa_acima_de_15_mb(reader_user, authed_client_factory):
    jpeg = _image_bytes()
    content = jpeg + b'\0' * (15 * MB - len(jpeg) + 1)

    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content))

    assert resp.status_code == 400
    assert '15 MB' in resp.json()['avatar'][0]
    reader_user.refresh_from_db()
    assert not reader_user.avatar


@pytest.mark.django_db
def test_recusa_formato_fora_da_lista(reader_user, authed_client_factory):
    content = _image_bytes(fmt='GIF', mode='P', color=1)
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content, name='anim.gif', fmt='GIF'))

    assert resp.status_code == 400
    assert 'JPG, PNG ou WebP' in resp.json()['avatar'][0]


@pytest.mark.django_db
def test_recusa_imagem_acima_de_50_megapixels(reader_user, authed_client_factory):
    # 7100 x 7100 = 50,4 MP. Preto e branco liso: o PNG fica com poucos kB,
    # mas aberto ocuparia dezenas de MB. É o formato de uma bomba.
    content = _image_bytes(size=(7100, 7100), fmt='PNG', mode='1', color=0)
    assert len(content) < MB

    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content, name='bomba.png', fmt='PNG'))

    assert resp.status_code == 400
    assert 'megapixels' in resp.json()['avatar'][0]


@pytest.mark.django_db
def test_foto_e_dados_no_mesmo_envio(reader_user, authed_client_factory):
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(_image_bytes()), bio='Leio sobre K-pop.')

    assert resp.status_code == 200, resp.content
    reader_user.refresh_from_db()
    assert reader_user.bio == 'Leio sobre K-pop.'
    assert reader_user.avatar.name.endswith('.webp')


@pytest.mark.django_db
def test_foto_invalida_nao_salva_os_outros_campos(reader_user, authed_client_factory):
    # Um envio só: se a foto falha, nada muda (o usuário não fica com metade).
    content = _image_bytes(fmt='GIF', mode='P', color=1)
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content, name='a.gif', fmt='GIF'), bio='Nova bio')

    assert resp.status_code == 400
    reader_user.refresh_from_db()
    assert reader_user.bio != 'Nova bio'


@pytest.mark.django_db
def test_trocar_a_foto_apaga_a_anterior(
    reader_user, authed_client_factory, django_capture_on_commit_callbacks,
):
    api = authed_client_factory(reader_user)
    with django_capture_on_commit_callbacks(execute=True):
        assert _patch(api, avatar=_upload(_image_bytes())).status_code == 200
    reader_user.refresh_from_db()
    antiga = Path(reader_user.avatar.path)
    assert antiga.exists()

    with django_capture_on_commit_callbacks(execute=True):
        resp = _patch(api, avatar=_upload(_image_bytes(color=(0, 0, 200))))
    assert resp.status_code == 200, resp.content

    reader_user.refresh_from_db()
    assert Path(reader_user.avatar.path).exists()
    assert not antiga.exists()


# ── Arquivo ruim ou malicioso ─────────────────────────────────────────────────

@pytest.mark.django_db
def test_arquivo_que_nao_e_imagem_e_recusado(reader_user, authed_client_factory):
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(b'isto nao e uma imagem'))

    # Quem recusa aqui é o ImageField do DRF, antes do process_avatar.
    assert resp.status_code == 400
    assert 'avatar' in resp.json()
    reader_user.refresh_from_db()
    assert not reader_user.avatar


@pytest.mark.django_db
def test_imagem_cortada_no_meio_e_recusada(reader_user, authed_client_factory):
    # Upload interrompido: o cabeçalho está inteiro, os pixels não.
    content = _image_bytes(size=(1200, 900), quality=95)
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content[:len(content) // 2]))

    assert resp.status_code == 400
    assert resp.json()['avatar'] == [MSG_ILEGIVEL]
    reader_user.refresh_from_db()
    assert not reader_user.avatar


class _LeituraContada(io.BytesIO):
    """Para o teste em vez de deixá-lo preso se a leitura não terminar."""

    LIMITE = 10_000

    def __init__(self, content):
        super().__init__(content)
        self.size = len(content)
        self.leituras = 0

    def _conta(self):
        self.leituras += 1
        assert self.leituras < self.LIMITE, 'a leitura da imagem entrou em laço'

    def read(self, *args):
        self._conta()
        return super().read(*args)

    def readline(self, *args):
        self._conta()
        return super().readline(*args)


def test_eps_com_tamanho_negativo_nao_prende_o_servidor():
    """CVE-2026-59203: até o Pillow 12.2, um EPS de 90 bytes com
    `%%BeginBinary` negativo fazia Image.open() reler o mesmo trecho para
    sempre. O formato só é conferido depois do open(), então bastava enviar o
    arquivo como foto de perfil para prender um processo do servidor."""
    eps = (
        b'%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 10 10\n%%EndComments\n'
        b'%x\n%y\n%%BeginBinary: -19\n%%EOF\n'
    )
    with pytest.raises(serializers.ValidationError) as erro:
        process_avatar(_LeituraContada(eps))
    assert erro.value.detail == [MSG_FORMATO]


def _png_com_exif(exif: bytes) -> bytes:
    def bloco(nome, dados):
        crc = zlib.crc32(nome + dados)
        return struct.pack('>I', len(dados)) + nome + dados + struct.pack('>I', crc)

    linha = b'\0' + b'\x10\x20\x30' * 8
    return (
        b'\x89PNG\r\n\x1a\n'
        + bloco(b'IHDR', struct.pack('>IIBBBBB', 8, 8, 8, 2, 0, 0, 0))
        + bloco(b'eXIf', exif)
        + bloco(b'IDAT', zlib.compress(linha * 8))
        + bloco(b'IEND', b'')
    )


@pytest.mark.django_db
@pytest.mark.parametrize('exif', [
    b'lixo' * 10,
    b'Exif\0\0' * 1000 + b'MM\0*\0\0\0\x08\0\0',
], ids=['lixo', 'prefixo-repetido'])
def test_png_com_exif_corrompido_e_recusado(exif, reader_user, authed_client_factory):
    # O ImageField aceita o arquivo, porque os pixels estão bons. O erro só
    # aparece ao ler a rotação, e o Pillow levanta SyntaxError: virava erro 500.
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(_png_com_exif(exif), name='a.png', fmt='PNG'))

    assert resp.status_code == 400
    assert resp.json()['avatar'] == [MSG_ILEGIVEL]
    reader_user.refresh_from_db()
    assert not reader_user.avatar


# ── Variações de imagem que chegam de verdade ─────────────────────────────────

@pytest.mark.django_db
@pytest.mark.parametrize('fmt, mode, color, save, modo_final', [
    ('WEBP', 'RGB', (10, 120, 200), {}, 'RGB'),
    ('JPEG', 'CMYK', (0, 200, 200, 20), {}, 'RGB'),
    ('JPEG', 'L', 128, {}, 'RGB'),
    ('PNG', 'P', 0, {}, 'RGB'),
    ('PNG', 'P', 0, {'transparency': 0}, 'RGBA'),
    ('PNG', 'LA', (128, 100), {}, 'RGBA'),
])
def test_modos_de_cor_viram_webp(
    fmt, mode, color, save, modo_final, reader_user, authed_client_factory,
):
    content = _image_bytes(size=(900, 600), fmt=fmt, mode=mode, color=color, **save)
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(content, fmt=fmt))

    assert resp.status_code == 200, resp.content
    img = _stored(reader_user)
    assert (img.format, img.size, img.mode) == ('WEBP', (512, 341), modo_final)


@pytest.mark.django_db
def test_perfil_de_cor_e_mantido(reader_user, authed_client_factory):
    # Sem o perfil ICC, foto de iPhone (Display P3) sai com a cor lavada.
    icc = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()
    api = authed_client_factory(reader_user)
    resp = _patch(api, avatar=_upload(_image_bytes(icc_profile=icc)))

    assert resp.status_code == 200, resp.content
    assert _stored(reader_user).info['icc_profile'] == icc
