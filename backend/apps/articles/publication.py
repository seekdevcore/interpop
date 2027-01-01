"""Datas e endereço que mudam quando uma matéria é publicada, republicada ou
editada (ADR-060).

Uma regra só para os dois caminhos de gravação: a API e o admin do Django.
"""
from collections.abc import Mapping

from django.utils import timezone

from .body_syntax import linked_images
from .models import Article

# O que o leitor vê na matéria. Destaque, editoria e situação não são edição.
READER_FIELDS = ('title', 'excerpt', 'body', 'cover_image', 'cover_caption')


def comparable(value):
    """Texto sem a diferença que o formulário cria: ao mandar multipart, o
    navegador troca `\\n` por `\\r\\n`."""
    return value.replace('\r\n', '\n').strip() if isinstance(value, str) else value


def publication_fields(before: Article | None, after: Mapping) -> dict:
    """Campos a gravar junto com a mudança.

    `before` é a matéria como está no banco (None ao criar); `after`, os campos
    que vão mudar. A primeira publicação preenche `published_at`, que não muda
    mais: é ela que ordena o site e escolhe as matérias do resumo semanal. Nela o
    endereço é refeito (vazio, o `save()` monta outro): o rascunho pode ter nascido
    com título provisório, e até ali ninguém recebeu o link. Depois não muda.

    Limite: um rascunho com data passada posta à mão no admin conta como já
    publicado, porque o banco não guarda se ele esteve no ar.
    """
    status = after.get('status', before.status if before else Article.Status.DRAFT)
    if status != Article.Status.PUBLISHED:
        return {}

    now = timezone.now()
    if after.get('published_at', before.published_at if before else None) is None:
        # Matéria antiga no ar sem data: ganha a data, mas o link já circula.
        goes_on_air = before is not None and before.status != Article.Status.PUBLISHED
        return {'published_at': now, **({'slug': ''} if goes_on_air else {})}
    if before is None:
        return {}
    if before.status != Article.Status.PUBLISHED:
        was_on_air = before.published_at is not None and before.published_at <= now
        return {'republished_at': now} if was_on_air else {}
    edited = any(
        comparable(after[field]) != comparable(getattr(before, field))
        for field in READER_FIELDS if field in after
    ) or _shows_new_photo(before, after)
    return {'edited_at': now} if edited else {}


def _shows_new_photo(before: Article, after: Mapping) -> bool:
    """Troca de foto: o corpo é o mesmo, mas o nome que ele cita é de outro arquivo."""
    new = {photo.name for photo in after.get('new_photos', ())}
    return bool(new and new & linked_images(after.get('body', before.body)))
