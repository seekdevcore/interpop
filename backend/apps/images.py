"""
Imagem enviada por alguém: validação e reprocessamento no servidor.

O arquivo nunca é guardado como veio:

- só JPG, PNG e WebP, até 50 megapixels. Acima disso a imagem é recusada
  antes de ser decodificada: um PNG liso de poucos kB pode ocupar gigabytes
  de RAM ao abrir (bomba de descompressão), e o servidor é uma KVM 1;
- do JPG de celular que traz uma segunda imagem dentro (MPO) fica a principal;
- o JPEG é decodificado já reduzido (`draft`, escala 1/2, 1/4 ou 1/8), o que
  corta a memória de uma foto de 50 MP de ~150 MB para poucos MB;
- a rotação do EXIF é aplicada, para a foto de celular não ficar deitada;
- sai em WebP ou JPEG, sem EXIF, XMP nem comentário: some o GPS, o aparelho e o
  autor. O perfil de cor (ICC) fica, porque não é dado pessoal e sem ele fotos
  em Display P3 perdem saturação;
- o nome do arquivo é aleatório. O nome original pode trazer dado pessoal
  ("maria-silva-em-casa.jpg").
"""
from __future__ import annotations

import io
import uuid

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework import serializers

MAX_PIXELS = 50_000_000
FORMATS = frozenset({'JPEG', 'MPO', 'PNG', 'WEBP'})

# Extensão e opções do Pillow para cada formato de saída. Sem `exif`/`xmp` o arquivo
# sai sem os dois; o comentário do JPEG original o Pillow copia se não vier vazio.
OUTPUTS = {
    'WEBP': ('webp', {'quality': 85, 'method': 4}),
    'JPEG': ('jpg', {'quality': 85, 'optimize': True, 'progressive': True, 'comment': b''}),
}

MSG_FORMATO = 'Envie uma imagem JPG, PNG ou WebP.'
MSG_PIXELS = (
    'Imagem com resolução grande demais (máximo de 50 megapixels). '
    'Reduza a foto e tente de novo.'
)
MSG_ILEGIVEL = 'Não foi possível ler a imagem. Tente outro arquivo.'


def rewrite_image(
    upload, *, max_mb: int, max_side: int, output: str = 'WEBP',
) -> ContentFile:
    """Valida o arquivo enviado e devolve a versão que vai para o storage.

    `max_side`: lado maior, em px; imagem menor não é ampliada. `output`: uma das
    chaves de `OUTPUTS`; em JPEG, o que era transparente fica branco. Levanta
    `serializers.ValidationError` com mensagem para quem enviou.
    """
    if upload.size > max_mb * 1024 * 1024:
        raise serializers.ValidationError(
            f'Imagem grande demais. O máximo é {max_mb} MB.')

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

    if img.format not in FORMATS:
        raise serializers.ValidationError(MSG_FORMATO)

    width, height = img.size
    if width * height > MAX_PIXELS:
        raise serializers.ValidationError(MSG_PIXELS)

    try:
        if img.format in ('JPEG', 'MPO'):
            img.draft('RGB', (max_side * 2, max_side * 2))
        icc_profile = img.info.get('icc_profile')

        img = ImageOps.exif_transpose(img)
        img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)

        has_alpha = img.mode in ('RGBA', 'LA', 'PA') or (
            img.mode == 'P' and 'transparency' in img.info
        )
        img = img.convert('RGBA' if has_alpha else 'RGB')
        if has_alpha and output == 'JPEG':
            white = Image.new('RGBA', img.size, 'white')
            img = Image.alpha_composite(white, img).convert('RGB')

        out = io.BytesIO()
        extension, options = OUTPUTS[output]
        # O arquivo sai em RGB: perfil de CMYK ou de cinza mudaria as cores.
        if icc_profile and icc_profile[16:20] == b'RGB ':
            options = {**options, 'icc_profile': icc_profile}
        img.save(out, format=output, **options)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        # SyntaxError: EXIF corrompido, ao ler a rotação.
        raise serializers.ValidationError(MSG_ILEGIVEL)

    return ContentFile(out.getvalue(), name=f'{uuid.uuid4().hex}.{extension}')
