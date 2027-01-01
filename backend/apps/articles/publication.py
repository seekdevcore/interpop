"""Datas de publicação, republicação e edição de uma matéria (ADR-060).

Uma regra só para os dois caminhos de gravação: a API e o admin do Django.
"""
from collections.abc import Mapping

from django.utils import timezone

from .models import Article

# O que o leitor vê na matéria. Destaque, editoria e situação não são edição.
READER_FIELDS = ('title', 'excerpt', 'body', 'cover_image', 'cover_caption')


def _comparable(value):
    """Texto sem a diferença que o formulário cria: ao mandar multipart, o
    navegador troca `\\n` por `\\r\\n`."""
    return value.replace('\r\n', '\n').strip() if isinstance(value, str) else value


def publication_dates(before: Article | None, after: Mapping) -> dict:
    """Datas a gravar junto com a mudança.

    `before` é a matéria como está no banco (None ao criar); `after`, os campos
    que vão mudar. A primeira publicação preenche `published_at`, que não muda
    mais: é ela que ordena o site e escolhe as matérias do resumo semanal.

    Limite: um rascunho com data passada posta à mão no admin conta como já
    publicado, porque o banco não guarda se ele esteve no ar.
    """
    status = after.get('status', before.status if before else Article.Status.DRAFT)
    if status != Article.Status.PUBLISHED:
        return {}

    now = timezone.now()
    if after.get('published_at', before.published_at if before else None) is None:
        return {'published_at': now}
    if before is None:
        return {}
    if before.status != Article.Status.PUBLISHED:
        was_on_air = before.published_at is not None and before.published_at <= now
        return {'republished_at': now} if was_on_air else {}
    edited = any(
        _comparable(after[field]) != _comparable(getattr(before, field))
        for field in READER_FIELDS if field in after
    )
    return {'edited_at': now} if edited else {}
