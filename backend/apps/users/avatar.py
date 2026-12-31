"""
Foto de perfil: validação e reprocessamento no servidor.

O usuário pode enviar até 15 MB (foto direto do celular), mas o arquivo não
é guardado como veio:

- só JPG, PNG e WebP, até 50 megapixels. Acima disso a imagem é recusada
  antes de ser decodificada: um PNG liso de poucos kB pode ocupar gigabytes
  de RAM ao abrir (bomba de descompressão), e o servidor é uma KVM 1;
- o JPEG é decodificado já reduzido (`draft`, escala 1/2, 1/4 ou 1/8), o que
  corta a memória de uma foto de 50 MP de ~150 MB para poucos MB;
- a rotação do EXIF é aplicada, para a foto de celular não ficar deitada;
- o lado maior fica com no máximo 512 px. O avatar aparece com até 80 px,
  então 512 cobre telas de alta densidade com folga;
- sai em WebP, sem EXIF nem XMP: some o GPS, o aparelho e o autor. O perfil
  de cor (ICC) fica, porque não é dado pessoal e sem ele fotos em Display P3
  perdem saturação;
- o nome do arquivo é aleatório. O nome original pode trazer dado pessoal
  ("maria-silva-em-casa.jpg").
"""
from __future__ import annotations

import io
import uuid

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework import serializers

AVATAR_MAX_BYTES = 15 * 1024 * 1024
AVATAR_MAX_PIXELS = 50_000_000
AVATAR_MAX_SIDE = 512
AVATAR_FORMATS = frozenset({'JPEG', 'PNG', 'WEBP'})

MSG_TAMANHO = 'Imagem grande demais. O máximo é 15 MB.'
MSG_FORMATO = 'Envie uma imagem JPG, PNG ou WebP.'
MSG_PIXELS = (
    'Imagem com resolução grande demais (máximo de 50 megapixels). '
    'Reduza a foto e tente de novo.'
)
MSG_ILEGIVEL = 'Não foi possível ler a imagem. Tente outro arquivo.'


def process_avatar(upload) -> ContentFile:
    """Valida o arquivo enviado e devolve a versão que vai para o storage.

    Levanta `serializers.ValidationError` com mensagem para o usuário.
    """
    if upload.size > AVATAR_MAX_BYTES:
        raise serializers.ValidationError(MSG_TAMANHO)

    upload.seek(0)
    try:
        # open() só lê o cabeçalho: formato e dimensões, sem decodificar.
        img = Image.open(upload)
    except (
        UnidentifiedImageError, OSError, ValueError, SyntaxError,
        Image.DecompressionBombError,
    ):
        # ValueError e SyntaxError: é como o Pillow recusa cabeçalho malformado.
        raise serializers.ValidationError(MSG_FORMATO)

    if img.format not in AVATAR_FORMATS:
        raise serializers.ValidationError(MSG_FORMATO)

    width, height = img.size
    if width * height > AVATAR_MAX_PIXELS:
        raise serializers.ValidationError(MSG_PIXELS)

    try:
        if img.format == 'JPEG':
            img.draft('RGB', (AVATAR_MAX_SIDE * 2, AVATAR_MAX_SIDE * 2))
        icc_profile = img.info.get('icc_profile')

        img = ImageOps.exif_transpose(img)
        img.thumbnail((AVATAR_MAX_SIDE, AVATAR_MAX_SIDE), Image.Resampling.LANCZOS)

        has_alpha = img.mode in ('RGBA', 'LA', 'PA') or (
            img.mode == 'P' and 'transparency' in img.info
        )
        img = img.convert('RGBA' if has_alpha else 'RGB')

        out = io.BytesIO()
        options = {'format': 'WEBP', 'quality': 85, 'method': 4}
        if icc_profile:
            options['icc_profile'] = icc_profile
        # Sem `exif`/`xmp` nas opções: o arquivo sai sem metadados.
        img.save(out, **options)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        # SyntaxError: EXIF corrompido, ao ler a rotação.
        raise serializers.ValidationError(MSG_ILEGIVEL)

    return ContentFile(out.getvalue(), name=f'{uuid.uuid4().hex}.webp')
