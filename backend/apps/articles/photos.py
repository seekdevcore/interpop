"""Biblioteca de fotos da matéria (ADR-062).

As fotos chegam junto com o salvar da matéria. Aqui a conferência e o preparo; a
gravação está em `serializers.py`, na mesma transação da matéria.
"""
from __future__ import annotations

import re
import unicodedata
from collections.abc import Collection, Iterable

from rest_framework.exceptions import ValidationError

from apps.images import rewrite_image

from .models import ArticlePhoto

MAX_PHOTOS = 5
MAX_MB = 10
# A foto ocupa no máximo a coluna do texto: 1600 px cobre telas de alta densidade.
MAX_SIDE = 1600

# O nome é o que o autor digita em `\image{…}`: chave e barra quebrariam o comando.
_NAME = re.compile(r'[\w ().-]{1,100}')

MSG_LIMIT = f'A matéria aceita até {MAX_PHOTOS} fotos, sem contar a capa.'
MSG_NAME = ('O nome do arquivo aceita até 100 letras, números, espaços, pontos, hífens, '
            'sublinhados e parênteses.')
MSG_REPEATED = 'Já existe uma foto com esse nome.'


def photo_name(upload) -> str:
    """Nome do arquivo com cada acento numa letra só, como o teclado escreve."""
    return unicodedata.normalize('NFC', upload.name).strip()


def prepare_photos(kept: Collection[str], uploads: Iterable) -> list[ArticlePhoto]:
    """Fotos novas, já regravadas e prontas para o banco.

    `kept`: nomes das que continuam na matéria. Levanta `ValidationError` com um
    aviso por arquivo recusado.
    """
    uploads = list(uploads)
    if uploads and len(kept) + len(uploads) > MAX_PHOTOS:
        raise ValidationError([MSG_LIMIT])

    photos, errors, taken = [], [], set(kept)
    for upload in uploads:
        name = photo_name(upload)
        try:
            if not _NAME.fullmatch(name):
                raise ValidationError(MSG_NAME)
            if name in taken:
                raise ValidationError(MSG_REPEATED)
            taken.add(name)
            image = rewrite_image(upload, max_mb=MAX_MB, max_side=MAX_SIDE)
            photos.append(ArticlePhoto(name=name, image=image))
        except ValidationError as error:
            message = str(error.detail[0])
            errors.append(f'“{name}”: {message[0].lower()}{message[1:]}')
    if errors:
        raise ValidationError(errors)
    return photos
