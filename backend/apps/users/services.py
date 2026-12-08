"""
Business logic for authentication.
Views stay thin; all token/cookie manipulation lives here.
"""
import logging
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken

from .serializers import UserMeSerializer

logger = logging.getLogger(__name__)


def _jwt_settings():
    return getattr(settings, 'SIMPLE_JWT', {})


# "Lembrar de mim" (réplica animada, Fatia 3; plano D2). A escolha do login
# viaja DENTRO do refresh token, numa claim assinada: o cliente não consegue
# trocá-la, e a rotação (rotate_refresh_token) a lê do token velho e a repete
# no novo. Um cookie à parte poderia ser editado; um campo no banco pediria
# migration; e o navegador não manda de volta o Max-Age do cookie, então não
# dá para inferir a escolha pelo próprio cookie.
REMEMBER_CLAIM = 'remember'


def _set_auth_cookies(
    response: Response, refresh: RefreshToken, *, remember: bool = True
) -> None:
    """Grava os dois cookies httpOnly.

    `remember=True`: o de acesso dura o tempo do access token e o de sessão
    (refresh), o do refresh token (30 dias). `remember=False`: os dois saem
    sem `max_age`, ou seja, sem Max-Age e sem Expires. Viram cookies de
    sessão do navegador e somem quando ele fecha. Os JWTs dentro deles
    continuam com o mesmo `exp`; muda só quanto tempo o navegador os guarda.
    """
    s   = _jwt_settings()
    access_str  = str(refresh.access_token)
    refresh_str = str(refresh)

    access_max_age: int | None = int(
        s.get('ACCESS_TOKEN_LIFETIME', timedelta(minutes=15)).total_seconds()
    )
    refresh_max_age: int | None = int(
        s.get('REFRESH_TOKEN_LIFETIME', timedelta(days=7)).total_seconds()
    )
    if not remember:
        access_max_age = refresh_max_age = None

    cookie_kwargs = dict(
        httponly=s.get('AUTH_COOKIE_HTTP_ONLY', True),
        secure=s.get('AUTH_COOKIE_SECURE', True),
        samesite=s.get('AUTH_COOKIE_SAMESITE', 'Lax'),
        path='/',
    )

    response.set_cookie(
        key=s.get('AUTH_COOKIE', 'access_token'),
        value=access_str,
        max_age=access_max_age,
        **cookie_kwargs,
    )
    # Restrict refresh cookie to only the refresh endpoint
    refresh_kwargs = {**cookie_kwargs, 'path': '/api/v1/auth/refresh/'}
    response.set_cookie(
        key=s.get('AUTH_COOKIE_REFRESH', 'refresh_token'),
        value=refresh_str,
        max_age=refresh_max_age,
        **refresh_kwargs,
    )


def _clear_auth_cookies(response: Response) -> None:
    s = _jwt_settings()
    response.delete_cookie(s.get('AUTH_COOKIE', 'access_token'))
    response.delete_cookie(
        s.get('AUTH_COOKIE_REFRESH', 'refresh_token'),
        path='/api/v1/auth/refresh/',
    )


def _new_refresh(user, remember: bool) -> RefreshToken:
    """Refresh token novo com a claim do "Lembrar de mim".

    `for_user` já grava o OutstandingToken antes da claim entrar. O registro
    fica sem ela, mas a blacklist procura pelo `jti`, que é o mesmo.
    """
    refresh = RefreshToken.for_user(user)
    refresh[REMEMBER_CLAIM] = bool(remember)
    return refresh


def issue_tokens_for_user(user, response: Response, *, remember: bool = True) -> None:
    """Create a fresh token pair and attach them as httpOnly cookies.

    O login passa a escolha da caixa "Lembrar de mim". O cadastro não tem a
    caixa e fica no padrão (`True`): sessão de 30 dias, como antes.
    """
    refresh = _new_refresh(user, remember)
    _set_auth_cookies(response, refresh, remember=remember)


def start_session(
    request, user, *, remember: bool, status_code: int = 200,
) -> Response:
    """A porta única para abrir sessão: senha, cadastro, Google e ligação.

    Devolve a resposta com os dados do usuário (`/auth/me/`) e os cookies
    de sessão. Nenhuma view chama `issue_tokens_for_user` direto (um teste
    varre o código). Assim, quando a Fatia A do ADR-049 trocar esta função
    por `start_session_or_challenge` (que devolve o desafio do app
    autenticador em vez dos cookies), as quatro entradas passam pela
    segunda etapa de uma vez, e o Google não vira um atalho que a pula.

    `remember` é obrigatório e nomeado: quem chama diz o que quer.
    """
    response = Response(
        UserMeSerializer(user, context={'request': request}).data,
        status=status_code,
    )
    issue_tokens_for_user(user, response, remember=remember)
    return response


def rotate_refresh_token(request, response: Response) -> bool:
    """
    Read the refresh cookie, rotate it, set new cookies.
    Returns False if the cookie is missing or invalid.

    Implementação: o claim `user_id` é lido do JWT (RefreshToken['user_id']),
    o token atual vai pra blacklist, e um novo par é emitido para o User
    correspondente. A versão anterior acessava `refresh.access_token.user`
    — atributo que **não existe** em AccessToken do SimpleJWT (só `.payload`)
    — e o `except Exception: pass` mascarava o AttributeError, fazendo TODO
    refresh retornar False silenciosamente. Sintoma: sessão expirava em
    15min reais (TTL do access) em vez de 7 dias. Bug histórico, identificado
    na auditoria de segurança 2026-05-20 (C1 do Improvement-system.md §11.1).
    """
    s           = _jwt_settings()
    cookie_name = s.get('AUTH_COOKIE_REFRESH', 'refresh_token')
    raw_token   = request.COOKIES.get(cookie_name)
    if not raw_token:
        return False
    try:
        refresh     = RefreshToken(raw_token)
        user_id     = refresh['user_id']
        # Sem a claim (token emitido antes do "Lembrar de mim"): continua
        # persistente, como era. Com ela, a escolha do login passa adiante;
        # sem isso, a primeira renovação devolveria um cookie de 30 dias.
        remember    = bool(refresh.get(REMEMBER_CLAIM, True))
        refresh.blacklist()
        user        = get_user_model().objects.get(pk=user_id)
        new_refresh = _new_refresh(user, remember)
        _set_auth_cookies(response, new_refresh, remember=remember)
        return True
    except Exception:
        # Logger expõe o motivo real (refresh inválido, expirado, blacklisted,
        # user deletado). Antes era `pass` silencioso — não fazer isso de novo.
        logger.warning('rotate_refresh_token failed', exc_info=True)
        return False


def logout_user(request, response: Response) -> None:
    """Blacklist the refresh token and clear both cookies."""
    s           = _jwt_settings()
    cookie_name = s.get('AUTH_COOKIE_REFRESH', 'refresh_token')
    raw_token   = request.COOKIES.get(cookie_name)
    if raw_token:
        try:
            RefreshToken(raw_token).blacklist()
        except Exception:
            # Expected on already-blacklisted/expired tokens — logamos como
            # info (não warning) porque é caminho normal de duplo-logout.
            logger.info('logout_user: token already invalid', exc_info=True)
    _clear_auth_cookies(response)


def blacklist_all_user_tokens(user) -> int:
    """Blacklist TODOS os refresh tokens outstanding do usuário.

    Usado quando trocar senha (ChangePasswordView) ou redefinir senha via
    email (PasswordResetConfirmSerializer). Garante que sessões abertas em
    outros dispositivos (notebook esquecido, celular vendido, navegador
    público) sejam invalidadas — não apenas a sessão atual.

    Retorna o número de tokens blacklistados (informação útil para audit).

    S7 do Improvement-system §11.6 — comportamento padrão de NYT, GitHub,
    Substack: trocar senha derruba TODAS as sessões. Sem isso, atacante que
    obteve senha continua logado mesmo depois do usuário "trocar".

    Implementação: SimpleJWT cria 1 OutstandingToken por chamada de
    `RefreshToken.for_user()` (caminho usado em `issue_tokens_for_user`).
    `BlacklistedToken.objects.bulk_create(ignore_conflicts=True)` é
    idempotente — re-blacklistar uma já blacklistada não estoura.
    """
    # Import local: evita carregar app token_blacklist no startup de
    # módulos que só precisam do helper de cookies.
    from django.utils import timezone
    from rest_framework_simplejwt.token_blacklist.models import (
        BlacklistedToken,
        OutstandingToken,
    )

    active_tokens = list(OutstandingToken.objects.filter(
        user=user,
        expires_at__gt=timezone.now(),
    ))
    # Count APENAS tokens ainda não blacklistados (bulk_create com
    # ignore_conflicts=True não distingue inserts reais de skipped;
    # contar antes/depois é a forma confiável).
    already_blacklisted_ids = set(
        BlacklistedToken.objects
        .filter(token__in=active_tokens)
        .values_list('token_id', flat=True)
    )
    new_count = sum(1 for t in active_tokens if t.pk not in already_blacklisted_ids)

    BlacklistedToken.objects.bulk_create(
        [BlacklistedToken(token=t) for t in active_tokens],
        ignore_conflicts=True,
    )
    logger.info(
        'blacklist_all_user_tokens: %d new tokens invalidated for user_id=%s '
        '(%d already blacklisted)',
        new_count, user.pk, len(active_tokens) - new_count,
    )
    return new_count
