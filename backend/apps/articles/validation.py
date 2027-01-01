"""O que a matéria precisa ter para ser salva e para ir ao ar (ADR-061).

Uma regra só para os dois caminhos de gravação: a API e o admin do Django. Os
limites ficam aqui, e não na coluna, que continua mais larga.
"""
from collections.abc import Mapping

from .body_syntax import body_errors, linked_articles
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


def article_errors(before: Article | None, changes: Mapping) -> dict[str, list[str]]:
    """Erros por campo; vazio quando a matéria pode ser salva.

    `before` é a matéria como está no banco (None ao criar); `changes`, os campos
    que vão mudar. Publicar confere o estado final, inclusive o que já estava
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
    if 'body' not in errors and _must_check_body(before, final('body')):
        if syntax := _syntax_errors(final('body')):
            errors['body'] = syntax
    return errors


def _must_check_body(before: Article | None, body: str) -> bool:
    """Numa matéria no ar, só se o corpo mudou. Senão, um `\\artigo` para matéria
    que saiu do ar impediria até corrigir o título."""
    on_air = before is not None and before.status == Article.Status.PUBLISHED
    return not on_air or comparable(body) != comparable(before.body)


def _syntax_errors(body: str) -> list[str]:
    on_air = Article.objects.filter(
        slug__in=linked_articles(body), status=Article.Status.PUBLISHED,
    )
    errors = body_errors(body, set(on_air.values_list('slug', flat=True)))
    extra = len(errors) - MAX_BODY_ERRORS
    if extra <= 0:
        return errors
    more = 'Há mais 1 erro no corpo.' if extra == 1 else f'Há mais {extra} erros no corpo.'
    return [*errors[:MAX_BODY_ERRORS], more]
