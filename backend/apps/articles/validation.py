"""O que a matéria precisa ter para ser salva e para ir ao ar (ADR-061).

Uma regra só para os dois caminhos de gravação: a API e o admin do Django. Os
limites ficam aqui, e não na coluna, que continua mais larga.
"""
from collections.abc import Collection, Mapping

from .body_syntax import body_errors, linked_articles, linked_images
from .models import Article
from .publication import comparable

MAX_LENGTH = {
    'title':   (120, 'O título aceita até 120 caracteres.'),
    'excerpt': (240, 'O resumo aceita até 240 caracteres.'),
}

# O rascunho só precisa do título, de onde sai o endereço.
TITLE_REQUIRED = 'O título é obrigatório.'
REQUIRED_TO_PUBLISH = {
    'title':         TITLE_REQUIRED,
    'excerpt':       'O resumo é obrigatório.',
    'body':          'O corpo é obrigatório.',
    'category':      'A categoria é obrigatória.',
    'cover_image':   'A imagem de capa é obrigatória.',
    'cover_caption': 'A legenda da capa é obrigatória (ex.: "Foto: Agência").',
}

# Um corpo todo errado não vira uma resposta gigante.
MAX_BODY_ERRORS = 50


def article_errors(
    before: Article | None, changes: Mapping, photos: Collection[str] | None = None,
) -> dict[str, list[str]]:
    """Erros por campo; vazio quando a matéria pode ser salva.

    `before` é a matéria como está no banco (None ao criar); `changes`, os campos
    que vão mudar; `photos`, os nomes da biblioteca depois de salvar (None: ela não
    muda). Publicar confere o estado final, inclusive o que já estava
    gravado: um PATCH só com a situação não escapa.
    """
    def final(field, default=None):
        return changes.get(field, getattr(before, field) if before else default)

    publishing = final('status', Article.Status.DRAFT) == Article.Status.PUBLISHED
    errors = {}

    for field, (limit, message) in MAX_LENGTH.items():
        if (publishing or field in changes) and len(comparable(final(field, ''))) > limit:
            errors[field] = [message]
    if not publishing:
        return errors

    for field, message in REQUIRED_TO_PUBLISH.items():
        value = final(field)
        if not (value.strip() if isinstance(value, str) else value):
            errors[field] = [message]
    if 'body' not in errors:
        saved = set(before.photos.values_list('name', flat=True)) if before else set()
        photos = saved if photos is None else set(photos)
        body = final('body')
        if _must_check_body(before, body, lost=saved - photos):
            if syntax := _syntax_errors(body, photos):
                errors['body'] = syntax
    return errors


def _must_check_body(before: Article | None, body: str, lost: set[str]) -> bool:
    """Numa matéria no ar, só se o corpo mudou ou se saiu uma foto que ele usa.
    Senão, um `\\artigo` para matéria que saiu do ar impediria até corrigir o título."""
    on_air = before is not None and before.status == Article.Status.PUBLISHED
    if not on_air or comparable(body) != comparable(before.body):
        return True
    return bool(lost and lost & linked_images(body))


def _syntax_errors(body: str, photos: Collection[str]) -> list[str]:
    on_air = Article.objects.filter(
        slug__in=linked_articles(body), status=Article.Status.PUBLISHED,
    )
    errors = body_errors(body, set(on_air.values_list('slug', flat=True)), photos)
    extra = len(errors) - MAX_BODY_ERRORS
    if extra <= 0:
        return errors
    more = 'Há mais 1 erro no corpo.' if extra == 1 else f'Há mais {extra} erros no corpo.'
    return [*errors[:MAX_BODY_ERRORS], more]
