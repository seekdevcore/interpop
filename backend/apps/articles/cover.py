"""Capa da matéria. O tratamento do arquivo é o de `apps/images.py` (ADR-062).

Sai em JPEG, e não em WebP como as outras imagens: a capa também vai no e-mail da
newsletter, e o Outlook para Windows não mostra WebP.
"""
from __future__ import annotations

from django.core.files.base import ContentFile

from apps.images import rewrite_image

MAX_MB = 10
# A capa ocupa a largura toda no topo da matéria.
MAX_SIDE = 1920


def process_cover(upload) -> ContentFile:
    return rewrite_image(upload, max_mb=MAX_MB, max_side=MAX_SIDE, output='JPEG')
