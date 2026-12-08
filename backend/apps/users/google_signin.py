"""
Entrar com Google (ADR-048, réplica animada Fatia 3b).

O botão oficial do Google (Google Identity Services) devolve ao navegador
um ID token (JWT RS256 assinado pelo Google). O navegador o manda para
`POST /api/v1/auth/google/`, e este módulo:

1. recusa, sem ir à rede, o que não tem a forma de um JWT do Google (três
   partes base64url, cabeçalho JSON com `alg` RS256 e `kid`); depois confere
   o token com `google-auth` (assinatura pelos certificados públicos do
   Google, guardados em cache pelo `max-age` da resposta; `aud` = nosso
   Client ID, `iss` do Google, `exp`/`iat`) e exige `email_verified`
   verdadeiro;
2. acha a conta pelo `sub` (Google já ligado) ou pelo e-mail, sem diferenciar
   maiúsculas;
3. cria a conta de leitor quando não há nenhuma, ou emite o `link_token`
   quando já existe uma conta com o e-mail e ela ainda não tem Google.

Não existe nenhum desvio que pule a verificação (nem por `DEBUG`, nem por
variável de ambiente). Sem `GOOGLE_OAUTH_CLIENT_ID`, nada aqui roda: a view
responde 404 e `verify_credential` recusa.

Toda falha de verificação vira a mesma `GoogleTokenError`, e a view responde
sempre o mesmo texto neutro. O motivo vai só para o log, sem o token e sem o
e-mail.
"""
from __future__ import annotations

import base64
import binascii
import json
import logging
import re
import secrets
import threading
import time
from dataclasses import dataclass

import urllib3
from django.conf import settings
from django.core import signing
from django.db import IntegrityError, transaction
from django.utils.text import slugify
from google.auth import exceptions as google_exceptions
from google.auth.transport import urllib3 as google_urllib3
from google.oauth2 import id_token

from apps.audit.models import AuditLog
from apps.audit.utils import get_client_ip

from .models import User
from .serializers import USERNAME_RE

logger = logging.getLogger(__name__)

# ── Mensagens ────────────────────────────────────────────────────────────────
# A mesma resposta para toda falha do Google: não diz se o token venceu, se é
# de outro app, se o e-mail não foi verificado ou se a conta não existe.
NEUTRAL_DETAIL = 'Não foi possível entrar com o Google. Tente de novo.'
LINK_NEUTRAL_DETAIL = 'Não foi possível ligar a conta. Entre com o Google de novo.'
LINK_EXPIRED_DETAIL = 'O tempo para ligar a conta acabou. Entre com o Google de novo.'
LINK_EXPIRED_CODE = 'link_expired'
LINK_REQUIRED_CODE = 'link_required'
# Iguais às do login por senha (LoginSerializer).
BANNED_DETAIL = 'Conta suspensa.'
WRONG_PASSWORD_DETAIL = 'Senha incorreta.'
MISSING_PASSWORD_DETAIL = 'Digite a sua senha.'
# Ligação com a conta bloqueada pelo django-axes (429). Não diz por quanto
# tempo nem confirma que a senha estava certa.
LOCKED_OUT_DETAIL = 'Muitas tentativas. Tente de novo mais tarde.'

# ── Verificação do ID token ──────────────────────────────────────────────────

# Um token do GIS tem ~1 a 2 KB. Acima disto nem tenta decodificar.
MAX_CREDENTIAL_LENGTH = 4096

# Sem tempo-limite, o urllib3 esperaria indefinidamente e prenderia um
# worker do gunicorn.
_HTTP = urllib3.PoolManager(
    timeout=urllib3.Timeout(connect=3.0, read=5.0),
    retries=False,
)

# Folga para relógio fora de hora entre o servidor e o Google.
CLOCK_SKEW_SECONDS = 10

# ── Cache dos certificados do Google (revisão de segurança do PR #79, G-03) ──
# A `google-auth` busca os certificados a CADA verificação, antes de olhar o
# token. Sem cache, cada POST (até lixo) prendia um worker por até 8 s, e o
# limite de tentativas se contorna trocando o X-Forwarded-For. O Google manda
# `Cache-Control: max-age` (umas 6 horas) e publica a chave nova antes de
# usá-la, então guardar pelo `max-age` é o que ele mesmo recomenda.
CERTS_URL = id_token._GOOGLE_OAUTH2_CERTS_URL
CERTS_DEFAULT_TTL_SECONDS = 300  # resposta sem `max-age` legível
CERTS_MIN_TTL_SECONDS = 60  # `max-age=0` não pode virar uma busca por token
CERTS_MAX_TTL_SECONDS = 24 * 3600
CERTS_FAILURE_TTL_SECONDS = 5  # falha guardada: no máximo uma busca a cada 5 s
_MAX_AGE_RE = re.compile(r'(?:^|,)\s*max-age\s*=\s*(\d+)\s*(?:,|$)', re.IGNORECASE)


class _CachedResponse:
    """O que `google.oauth2.id_token._fetch_certs` lê de uma resposta."""

    def __init__(self, data: bytes):
        self.status = 200
        self.headers: dict[str, str] = {}
        self.data = data


def _certs_ttl(headers) -> int:
    value = None
    if headers is not None:
        try:
            value = headers.get('Cache-Control') or headers.get('cache-control')
        except AttributeError:
            value = None
    match = _MAX_AGE_RE.search(value) if isinstance(value, str) else None
    if match is None:
        return CERTS_DEFAULT_TTL_SECONDS
    return max(CERTS_MIN_TTL_SECONDS, min(int(match.group(1)), CERTS_MAX_TTL_SECONDS))


def _certs_payload_ok(data) -> bool:
    if not isinstance(data, bytes | bytearray):
        return False
    try:
        parsed = json.loads(data)
    except (ValueError, RecursionError):
        return False
    return isinstance(parsed, dict) and bool(parsed)


class _CertsCache:
    """Transporte da `google-auth` com cache, por processo, só para a URL dos
    certificados do Google. Qualquer outra URL passa direto.

    - Resposta 200 com um objeto JSON não vazio: guardada pelo `max-age`
      (entre `CERTS_MIN_TTL_SECONDS` e `CERTS_MAX_TTL_SECONDS`).
    - Falha de rede, status diferente de 200 ou corpo inválido: a falha fica
      guardada por `CERTS_FAILURE_TTL_SECONDS` e vira `TransportError`, que
      `verify_credential` transforma na resposta neutra.
    - Seguro entre threads: uma busca por vez; quem chega durante a busca
      espera por ela e usa o resultado, em vez de abrir outra.
    """

    def __init__(self, inner, *, clock=time.monotonic):
        self._inner = inner
        self._clock = clock
        self._lock = threading.Lock()
        self._data: bytes | None = None
        self._expires_at = 0.0
        self._failed_until = 0.0

    def _cached(self, now: float):
        if self._data is not None and now < self._expires_at:
            return _CachedResponse(self._data)
        if now < self._failed_until:
            raise google_exceptions.TransportError('certificados do Google indisponíveis (em cache)')
        return None

    def __call__(self, url, method='GET', body=None, headers=None, timeout=None, **kwargs):
        if url != CERTS_URL or method != 'GET':
            return self._inner(
                url, method=method, body=body, headers=headers, timeout=timeout, **kwargs,
            )
        hit = self._cached(self._clock())
        if hit is not None:
            return hit
        with self._lock:
            # Outra thread pode ter buscado enquanto esta esperava o lock.
            hit = self._cached(self._clock())
            if hit is not None:
                return hit
            try:
                response = self._inner(
                    url, method=method, body=body, headers=headers, timeout=timeout, **kwargs,
                )
            except google_exceptions.TransportError:
                self._failed_until = self._clock() + CERTS_FAILURE_TTL_SECONDS
                raise
            data = getattr(response, 'data', None)
            if getattr(response, 'status', None) != 200 or not _certs_payload_ok(data):
                self._failed_until = self._clock() + CERTS_FAILURE_TTL_SECONDS
                raise google_exceptions.TransportError('certificados do Google: resposta inválida')
            self._data = bytes(data)
            self._expires_at = self._clock() + _certs_ttl(getattr(response, 'headers', None))
            self._failed_until = 0.0
            return _CachedResponse(self._data)


_REQUEST = _CertsCache(google_urllib3.Request(_HTTP))

# ── Filtro antes da rede (revisão de segurança do PR #79, G-03) ──────────────
# O ID token do Google é um JWT RS256 com `kid`. O que não tem essa forma é
# recusado aqui, sem buscar certificado nenhum. A verificação de verdade
# continua toda com a `google-auth`; isto só barra o lixo antes.
_B64URL_SEGMENT = re.compile(r'[A-Za-z0-9_-]+')


def _looks_like_google_jwt(credential: str) -> bool:
    parts = credential.split('.')
    if len(parts) != 3 or not all(_B64URL_SEGMENT.fullmatch(p) for p in parts):
        return False
    segment = parts[0]
    try:
        raw = base64.urlsafe_b64decode(segment + '=' * (-len(segment) % 4))
        header = json.loads(raw)
    except (ValueError, binascii.Error, RecursionError):
        # ValueError inclui UnicodeDecodeError e JSONDecodeError.
        return False
    if not isinstance(header, dict):
        return False
    kid = header.get('kid')
    return header.get('alg') == 'RS256' and isinstance(kid, str) and bool(kid)


class GoogleTokenError(Exception):
    """O ID token não serve. O motivo é para o log, nunca para a resposta."""


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    given_name: str
    family_name: str
    name: str


def _text(claims: dict, key: str) -> str:
    value = claims.get(key)
    return value.strip() if isinstance(value, str) else ''


def verify_credential(credential: str) -> GoogleIdentity:
    """Confere o ID token do Google e devolve só o que a conta usa.

    Levanta `GoogleTokenError` para qualquer problema: Client ID ausente,
    token malformado, assinatura, `aud`, `iss`, validade, e-mail não
    verificado, falha de rede ao buscar os certificados.
    """
    client_id = settings.GOOGLE_OAUTH_CLIENT_ID
    if not client_id:
        # `audience=None` faria a biblioteca PULAR a conferência do `aud`.
        raise GoogleTokenError('GOOGLE_OAUTH_CLIENT_ID vazio')
    if (
        not isinstance(credential, str)
        or not credential
        or len(credential) > MAX_CREDENTIAL_LENGTH
    ):
        raise GoogleTokenError('credential ausente ou de tamanho inválido')
    if not _looks_like_google_jwt(credential):
        raise GoogleTokenError('não tem a forma de um JWT RS256 do Google')

    try:
        claims = id_token.verify_oauth2_token(
            credential,
            _REQUEST,
            audience=client_id,
            clock_skew_in_seconds=CLOCK_SKEW_SECONDS,
        )
    except (
        ValueError,  # inclui MalformedError/InvalidValue (aud, exp, assinatura)
        KeyError,  # token sem `iss`
        TypeError,
        google_exceptions.GoogleAuthError,  # iss errado, TransportError
    ) as exc:
        raise GoogleTokenError(f'verificação recusou: {type(exc).__name__}') from None

    if not isinstance(claims, dict):
        raise GoogleTokenError('claims não é um objeto')
    # `is True`: não aceita "true" (texto), 1 nem ausência.
    if claims.get('email_verified') is not True:
        raise GoogleTokenError('email_verified não é true')

    sub = claims.get('sub')
    email = claims.get('email')
    if not isinstance(sub, str) or not sub or len(sub) > 255:
        raise GoogleTokenError('sub ausente ou inválido')
    if not isinstance(email, str) or '@' not in email or len(email) > 254:
        raise GoogleTokenError('email ausente ou inválido')

    return GoogleIdentity(
        sub=sub,
        email=email.strip().lower(),
        given_name=_text(claims, 'given_name'),
        family_name=_text(claims, 'family_name'),
        name=_text(claims, 'name'),
    )


# ── Busca da conta ───────────────────────────────────────────────────────────

class AmbiguousAccount(Exception):
    """Mais de uma conta com o mesmo e-mail (só em caixa diferente)."""


def find_account(sub: str, email: str) -> User | None:
    """Pelo `sub` primeiro (Google já ligado); senão, pelo e-mail.

    O e-mail é comparado sem diferenciar maiúsculas. Contas antigas podem
    ter duas linhas que só diferem na caixa; nesse caso não dá para saber
    qual é a certa, e a view responde a mensagem neutra.
    """
    by_sub = User.objects.filter(google_sub=sub).first()
    if by_sub is not None:
        return by_sub
    matches = list(User.objects.filter(email__iexact=email)[:2])
    if len(matches) > 1:
        raise AmbiguousAccount
    return matches[0] if matches else None


def sub_taken(sub: str, *, exclude_pk=None) -> bool:
    qs = User.objects.filter(google_sub=sub)
    if exclude_pk is not None:
        qs = qs.exclude(pk=exclude_pk)
    return qs.exists()


# ── Conta nova ───────────────────────────────────────────────────────────────

USERNAME_BASE_MAX = 40
_USERNAME_ATTEMPTS = 10
FALLBACK_USERNAME = 'leitor'
FALLBACK_FIRST_NAME = 'Leitor'


def _username_base(given: str, family: str, name: str) -> str:
    full = f'{given} {family}'.strip() or name
    # slugify: NFKD para ASCII, minúsculas, sem pontuação; espaço vira '-'.
    slug = slugify(full.replace("'", '')).replace('-', '.')
    slug = re.sub(r'[^a-z0-9_.]', '', slug)
    slug = re.sub(r'\.{2,}', '.', slug).strip('.')
    slug = slug[:USERNAME_BASE_MAX].rstrip('.')
    return slug or FALLBACK_USERNAME


def generate_username(given: str, family: str, name: str) -> str:
    """Nome de usuário público a partir do NOME do Google, nunca do e-mail.

    O nome de usuário aparece no perfil e nos comentários. O nome e o
    sobrenome já são públicos (`full_name`); um pedaço do e-mail não é, e
    ajudaria spam e phishing. Por isso: `ana.souza.3f9a` (nome em ASCII +
    sufixo aleatório de 4 hex), com o mesmo formato que o cadastro aceita.
    O sufixo sempre presente evita adivinhar o nome de usuário de alguém
    só pelo nome dele.
    """
    base = _username_base(given, family, name)
    for _ in range(_USERNAME_ATTEMPTS):
        candidate = f'{base}.{secrets.token_hex(2)}'
        if not User.objects.filter(username__iexact=candidate).exists():
            break
    else:
        candidate = f'{base}.{secrets.token_hex(6)}'
    if not USERNAME_RE.match(candidate):  # o slug já garante; defesa barata
        candidate = f'{FALLBACK_USERNAME}.{secrets.token_hex(6)}'
    return candidate


def create_google_account(identity: GoogleIdentity) -> User | None:
    """Cria a conta de leitor, sem senha, já ligada ao Google.

    Devolve None se outra requisição criou a conta (ou ligou o `sub`) no
    meio do caminho: o índice único do banco recusa, e a view responde a
    mensagem neutra em vez de um 500.

    Efeitos do cadastro por senha que valem aqui: e-mail em minúsculas e
    cargo de leitor. O cadastro não grava aceite de termos (o aviso abaixo
    do botão cumpre esse papel) nem manda e-mail de boas-vindas. A foto do
    Google não é guardada (ADR-008).
    """
    first_name = (identity.given_name or identity.name or FALLBACK_FIRST_NAME)[:150]
    last_name = identity.family_name[:150]
    try:
        with transaction.atomic():
            return User.objects.create_user(
                email=identity.email,
                password=None,  # set_password(None) = senha inutilizável
                username=generate_username(
                    identity.given_name, identity.family_name, identity.name,
                ),
                first_name=first_name,
                last_name=last_name,
                role=User.Role.USER,
                google_sub=identity.sub,
            )
    except IntegrityError:
        logger.info('google: corrida ao criar a conta; respondida a mensagem neutra')
        return None


# ── Ligação de conta existente ───────────────────────────────────────────────

LINK_SALT = 'apps.users.google.link'
LINK_MAX_AGE = 600  # 10 minutos


class LinkTokenError(Exception):
    """link_token vencido, adulterado ou de outro propósito."""


def make_link_token(user: User, identity: GoogleIdentity, *, remember: bool) -> str:
    """Assinado (HMAC com a SECRET_KEY e um salt só deste uso), não cifrado.

    Leva o `sub` e o e-mail do Google, o id da conta achada e o `remember`
    da entrada (o Google entra sempre com 30 dias). Quem o recebe é o dono
    da conta Google, que já conhece esses dados.
    """
    return signing.dumps(
        {
            'sub': identity.sub,
            'email': identity.email,
            'uid': str(user.pk),
            'remember': bool(remember),
        },
        salt=LINK_SALT,
    )


def read_link_token(token: str) -> dict:
    if not isinstance(token, str) or not token or len(token) > 2048:
        raise LinkTokenError('link_token ausente')
    try:
        payload = signing.loads(token, salt=LINK_SALT, max_age=LINK_MAX_AGE)
    except signing.BadSignature:  # inclui SignatureExpired
        raise LinkTokenError('link_token inválido ou vencido') from None
    if (
        not isinstance(payload, dict)
        or not all(isinstance(payload.get(k), str) and payload.get(k) for k in ('sub', 'email', 'uid'))
        or not isinstance(payload.get('remember'), bool)
    ):
        raise LinkTokenError('link_token com formato inesperado')
    return payload


def link_google_sub(user: User, sub: str) -> bool:
    """Grava o `sub` só se a conta ainda não tem Google. Atômico.

    O UPDATE condicional (`google_sub IS NULL`) e o índice único fecham as
    corridas: duas ligações ao mesmo tempo, ou o `sub` indo para outra conta
    entre a conferência e a gravação. Devolve False em qualquer desses casos.
    """
    try:
        with transaction.atomic():
            updated = User.objects.filter(
                pk=user.pk, google_sub__isnull=True,
            ).update(google_sub=sub)
    except IntegrityError:
        return False
    if updated:
        user.google_sub = sub
    return bool(updated)


# ── Auditoria ────────────────────────────────────────────────────────────────

SIGNUP_ACTION = 'auth.google.signup'
LINK_ACTION = 'auth.google.link'


def record_audit(request, user: User, action: str, status_code: int) -> None:
    """Linha própria em `audit_logs`, além da genérica do middleware.

    A genérica fica sem autor (o leitor ainda não tinha sessão quando a
    requisição chegou). Esta diz quem e o quê: "conta criada pelo Google"
    ou "conta ligada ao Google". Não grava o token, o `sub` nem o e-mail;
    o autor já aponta a conta.
    """
    try:
        AuditLog.objects.create(
            actor=user,
            action=action,
            target_repr=f'user:{user.pk}',
            request_path=request.path[:500],
            request_method=request.method,
            response_status=status_code,
            ip_address=get_client_ip(request),
            user_agent=request.META.get('HTTP_USER_AGENT', '')[:500],
        )
    except Exception:  # a auditoria não derruba a entrada (igual ao middleware)
        logger.exception('google: falha ao gravar a auditoria de %s', action)
