"""
Foto de perfil. O tratamento do arquivo é o de `apps/images.py`.

O usuário pode enviar até 15 MB (foto direto do celular). O lado maior fica com
no máximo 512 px: o avatar aparece com até 80 px, então 512 cobre telas de alta
densidade com folga.
"""
from __future__ import annotations

from django.core.files.base import ContentFile

from apps.images import rewrite_image

AVATAR_MAX_MB = 15
AVATAR_MAX_SIDE = 512


def process_avatar(upload) -> ContentFile:
    return rewrite_image(upload, max_mb=AVATAR_MAX_MB, max_side=AVATAR_MAX_SIDE)
