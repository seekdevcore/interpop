"""
Classes de permissão do DRF. Todas perguntam a `user_can` (ADR-054): o que cada
cargo pode é editável pelo site, então nenhuma confere o cargo.
"""
from collections.abc import Mapping

from rest_framework.permissions import SAFE_METHODS, BasePermission

from .access import user_can
from .permission_catalog import (
    ARTICLES_CREATE,
    ARTICLES_DELETE_OTHERS,
    ARTICLES_EDIT_OTHERS,
    ARTICLES_MANAGE_OWN,
    ARTICLES_REVIEW,
    COMMENTS_DELETE_OTHERS,
    COMMENTS_DELETE_OWN,
    PERMISSIONS,
)


def Can(*codes: str) -> type[BasePermission]:
    """`permission_classes = [Can(METRICS_VIEW)]`: vale também para ler.
    Com mais de um código, basta a pessoa ter um deles.

    Código fora da lista quebra ao importar, e não em silêncio no primeiro
    acesso (`user_can` negaria a todos).
    """
    if not codes:
        raise ValueError('Can() precisa de ao menos uma permissão.')
    for code in codes:
        if code not in PERMISSIONS:
            raise ValueError(f'Permissão desconhecida: {code}')

    class _Can(BasePermission):
        def has_permission(self, request, view):
            return any(user_can(request.user, code) for code in codes)

    _Can.__name__ = f'Can({", ".join(codes)})'
    return _Can


class ArticleAccess(BasePermission):
    """Ler é público. Escrever depende de a matéria ser da pessoa ou de outra.

    A checagem por objeto é o que impede um editor de mudar a matéria de outro
    chamando a API direto. Conta suspensa continua lendo, como qualquer
    visitante, por isso `IsNotBanned` não serve na view inteira.
    """
    @staticmethod
    def _others(request):
        return ARTICLES_DELETE_OTHERS if request.method == 'DELETE' else ARTICLES_EDIT_OTHERS

    @staticmethod
    def _only_marks(request):
        """Só liga ou desliga o destaque: para isso basta `articles.review`, em
        matéria de qualquer pessoa (ADR-052)."""
        return (
            request.method == 'PATCH'
            and isinstance(request.data, Mapping)
            and 'is_featured' in request.data
            and set(request.data) <= {'is_featured', 'version'}
            and user_can(request.user, ARTICLES_REVIEW)
        )

    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        if not IsNotBanned().has_permission(request, view):
            self.message = IsNotBanned.message
            return False
        if request.method == 'POST':
            return user_can(request.user, ARTICLES_CREATE)
        return (
            user_can(request.user, ARTICLES_MANAGE_OWN)
            or user_can(request.user, self._others(request))
            or self._only_marks(request)
        )

    def has_object_permission(self, request, view, obj):
        if request.method in SAFE_METHODS:
            return True
        own = obj.author_id == request.user.pk
        return (
            user_can(request.user, ARTICLES_MANAGE_OWN if own else self._others(request))
            or self._only_marks(request)
        )


class CommentDeleteAccess(BasePermission):
    def has_object_permission(self, request, view, obj):
        own = obj.author_id == request.user.pk
        return user_can(request.user, COMMENTS_DELETE_OWN if own else COMMENTS_DELETE_OTHERS)


class IsNotBanned(BasePermission):
    """Bloqueia requests de usuários autenticados banidos. Permite anônimos
    (que devem ser tratados por IsAuthenticated quando login for exigido).

    Adequada para `DEFAULT_PERMISSION_CLASSES` — endpoints públicos (AllowAny)
    continuam permitindo anon mesmo com IsNotBanned no default, pois o
    `permission_classes = [AllowAny]` no view sobrescreve o default inteiro.

    S8 do Improvement-system §11.6 — defense in depth: além do bloqueio em
    LoginSerializer e da imunidade de dev/admin, qualquer banned authenticated
    é cortado no nível da request.

    `user_can` também nega a conta suspensa. Esta classe diz o motivo, então
    vem antes de `Can(...)` na lista.
    """
    message = 'Sua conta foi suspensa.'

    def has_permission(self, request, view):
        user = request.user
        return not (user.is_authenticated and user.is_banned)
