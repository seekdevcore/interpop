"""
Entrar com Google (réplica animada, Fatia 3b; ADR-048).

A verificação do Google é a da biblioteca `google-auth` de verdade: os
tokens daqui são JWTs RS256 assinados com uma chave RSA gerada no teste, e
só a busca dos certificados públicos do Google (`_fetch_certs`, que iria à
rede) é trocada por um dublê que devolve a chave pública do teste. Assim a
assinatura, o `aud`, o `iss`, o `exp` e o `alg` passam pelo mesmo código que
roda em produção. Não há nenhum desvio no código de produção para pular a
verificação: o dublê existe só aqui, com `mock.patch`.

Rotas:
- `POST /api/v1/auth/google/` com `{"credential": "<id token>"}`;
- `POST /api/v1/auth/google/link/` com `{"link_token": "...", "password": "..."}`.
"""
from __future__ import annotations

import base64
import json
import re
import threading
import time
from datetime import timedelta
from types import SimpleNamespace
from unittest import mock

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from django.conf import settings
from django.core import signing
from django.core.cache import cache
from django.db import IntegrityError
from freezegun import freeze_time
from google.auth import crypt
from google.auth import jwt as google_jwt
from google.auth.exceptions import TransportError
from google.oauth2 import id_token as google_id_token
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.audit.models import AuditLog
from apps.users import google_signin
from apps.users.models import User
from apps.users.serializers import USERNAME_RE, _validate_username

GOOGLE_URL = '/api/v1/auth/google/'
LINK_URL = '/api/v1/auth/google/link/'

CLIENT_ID = 'teste-cliente.apps.googleusercontent.com'
KID = 'chave-de-teste'
SUB = '109876543210987654321'

ACCESS_COOKIE = 'access_token'
REFRESH_COOKIE = 'refresh_token'
REFRESH_SECONDS = int(settings.SIMPLE_JWT['REFRESH_TOKEN_LIFETIME'].total_seconds())

NEUTRAL = {'detail': 'Não foi possível entrar com o Google. Tente de novo.'}
LINK_NEUTRAL = 'Não foi possível ligar a conta. Entre com o Google de novo.'

READER_EMAIL = 'leitor@interpop.test'
READER_PASSWORD = 'SenhaForte!2026'

_DROP = object()

# A função de verdade, guardada antes de o `_ambiente` trocá-la pelo dublê:
# os testes do cache de certificados precisam dela.
_REAL_FETCH_CERTS = google_id_token._fetch_certs


# ── Chaves e tokens de teste ─────────────────────────────────────────────────

def _pem_pair():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private_pem = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )
    public_pem = key.public_key().public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    return private_pem, public_pem


@pytest.fixture(scope='module')
def keys():
    """Par do "Google" (cuja pública o dublê devolve) e par de um intruso."""
    google_private, google_public = _pem_pair()
    intruder_private, _ = _pem_pair()
    return {
        'private': google_private,
        'public': google_public.decode(),
        'intruder': intruder_private,
    }


@pytest.fixture(autouse=True)
def _ambiente(settings, keys):
    """Client ID configurado, limite de tentativas zerado e certificados
    do Google trocados pela chave pública do teste (nada vai à rede)."""
    settings.GOOGLE_OAUTH_CLIENT_ID = CLIENT_ID
    cache.clear()
    with mock.patch(
        'google.oauth2.id_token._fetch_certs',
        return_value={KID: keys['public']},
    ) as fetch:
        yield fetch
    cache.clear()


def make_credential(keys, *, signer_key=None, **claims) -> str:
    now = int(time.time())
    payload = {
        'iss': 'https://accounts.google.com',
        'aud': CLIENT_ID,
        'azp': CLIENT_ID,
        'sub': SUB,
        'email': 'ana.souza@gmail.com',
        'email_verified': True,
        'name': 'Ana Souza',
        'given_name': 'Ana',
        'family_name': 'Souza',
        'picture': 'https://lh3.googleusercontent.com/a/foto-da-ana',
        'iat': now,
        'exp': now + 3600,
    }
    payload.update(claims)
    payload = {k: v for k, v in payload.items() if v is not _DROP}
    signer = crypt.RSASigner.from_string(signer_key or keys['private'], key_id=KID)
    return google_jwt.encode(signer, payload, key_id=KID).decode()


def _b64(obj) -> str:
    raw = json.dumps(obj, separators=(',', ':')).encode()
    return base64.urlsafe_b64encode(raw).rstrip(b'=').decode()


def _google(client, credential):
    return client.post(GOOGLE_URL, data={'credential': credential}, format='json')


def _link(client, link_token, password=READER_PASSWORD):
    return client.post(
        LINK_URL,
        data={'link_token': link_token, 'password': password},
        format='json',
    )


def _assert_no_session(resp):
    assert ACCESS_COOKIE not in resp.cookies
    assert REFRESH_COOKIE not in resp.cookies


def _assert_session_30_days(resp):
    """Google entra sempre com "lembrar" ligado (30 dias), dito explicitamente."""
    refresh = resp.cookies[REFRESH_COOKIE]
    assert int(refresh['max-age']) == REFRESH_SECONDS
    assert RefreshToken(refresh.value)['remember'] is True


@pytest.fixture
def linked_reader(reader_user):
    reader_user.google_sub = SUB
    reader_user.save(update_fields=['google_sub'])
    return reader_user


# ── Configuração ─────────────────────────────────────────────────────────────

@pytest.mark.django_db
def test_sem_client_id_as_duas_rotas_respondem_404(settings, keys, _ambiente):
    settings.GOOGLE_OAUTH_CLIENT_ID = ''
    client = APIClient()
    assert _google(client, make_credential(keys)).status_code == 404
    assert _link(client, 'qualquer').status_code == 404
    # Sem Client ID nem tenta buscar os certificados do Google.
    _ambiente.assert_not_called()
    assert not User.objects.filter(email='ana.souza@gmail.com').exists()


def test_as_duas_rotas_usam_o_limite_de_tentativas_do_login():
    from rest_framework.throttling import ScopedRateThrottle

    from apps.users.views import GoogleLinkView, GoogleLoginView, LoginView

    for view in (GoogleLoginView, GoogleLinkView):
        assert ScopedRateThrottle in view.throttle_classes
        assert view.throttle_scope == LoginView.throttle_scope == 'auth'


# ── Login CSRF: só JSON ──────────────────────────────────────────────────────

@pytest.mark.django_db
@pytest.mark.parametrize('url', [GOOGLE_URL, LINK_URL])
@pytest.mark.parametrize('fmt', ['form', 'multipart'])
def test_corpo_de_formulario_e_recusado_com_415(keys, url, fmt):
    """Um formulário de outro site consegue mandar form-urlencoded ou
    multipart sem preflight de CORS. Só JSON força o preflight, que o
    CORS do backend recusa para origens de fora: é a defesa contra login
    CSRF (alguém fazer o navegador do leitor entrar na conta do atacante)."""
    client = APIClient()
    data = (
        {'credential': make_credential(keys)}
        if url == GOOGLE_URL
        else {'link_token': 'x', 'password': 'y'}
    )
    if fmt == 'form':
        resp = client.post(
            url,
            data='&'.join(f'{k}={v}' for k, v in data.items()),
            content_type='application/x-www-form-urlencoded',
        )
    else:
        resp = client.post(url, data=data, format='multipart')
    assert resp.status_code == 415
    _assert_no_session(resp)
    assert not User.objects.filter(email='ana.souza@gmail.com').exists()


# ── Verificação do token ─────────────────────────────────────────────────────

def _alg_none(keys):
    header = _b64({'alg': 'none', 'typ': 'JWT', 'kid': KID})
    now = int(time.time())
    body = _b64({
        'iss': 'https://accounts.google.com', 'aud': CLIENT_ID, 'sub': SUB,
        'email': 'ana.souza@gmail.com', 'email_verified': True,
        'iat': now, 'exp': now + 3600,
    })
    return f'{header}.{body}.'


BAD_CREDENTIALS = {
    'aud de outro app': lambda k: make_credential(k, aud='outro-app.apps.googleusercontent.com'),
    'iss falso': lambda k: make_credential(k, iss='https://accounts.google.com.evil.example'),
    'sem iss': lambda k: make_credential(k, iss=_DROP),
    'vencido': lambda k: make_credential(
        k, iat=int(time.time()) - 7200, exp=int(time.time()) - 3600,
    ),
    'assinado por outra chave': lambda k: make_credential(k, signer_key=k['intruder']),
    'alg none': _alg_none,
    'email_verified false': lambda k: make_credential(k, email_verified=False),
    'email_verified ausente': lambda k: make_credential(k, email_verified=_DROP),
    'email_verified como texto': lambda k: make_credential(k, email_verified='true'),
    'sem sub': lambda k: make_credential(k, sub=_DROP),
    'sub vazio': lambda k: make_credential(k, sub=''),
    'sem e-mail': lambda k: make_credential(k, email=_DROP),
    'lixo': lambda k: 'isto-nao-e-um-jwt',
    'vazio': lambda k: '',
}


@pytest.mark.django_db
@pytest.mark.parametrize('caso', list(BAD_CREDENTIALS))
def test_token_invalido_da_resposta_neutra_e_identica(keys, caso):
    credential = BAD_CREDENTIALS[caso](keys)
    resp = _google(APIClient(), credential)
    assert resp.status_code == 400
    # O mesmo corpo para qualquer falha: sem o motivo e sem o e-mail.
    assert resp.json() == NEUTRAL
    assert b'ana.souza' not in resp.content
    _assert_no_session(resp)
    assert not User.objects.filter(email='ana.souza@gmail.com').exists()


@pytest.mark.django_db
@pytest.mark.parametrize('body', [
    {},
    {'credential': None},
    {'credential': 123},
    {'credential': ['a']},
    {'credential': 'a' * 10_000},
    ['credential'],
])
def test_corpo_malformado_da_resposta_neutra(body):
    resp = APIClient().post(GOOGLE_URL, data=body, format='json')
    assert resp.status_code == 400
    assert resp.json() == NEUTRAL


@pytest.mark.django_db
def test_falha_de_rede_ao_buscar_certificados_da_resposta_neutra(keys, _ambiente):
    _ambiente.side_effect = TransportError('sem rede')
    resp = _google(APIClient(), make_credential(keys))
    assert resp.status_code == 400
    assert resp.json() == NEUTRAL


# ── Filtro antes da rede (revisão de segurança, G-03) ────────────────────────
# Qualquer coisa sem a forma de um JWT do Google é recusada antes de buscar os
# certificados. Sem o filtro, cada lixo fazia uma ida à rede de até 8 s, com o
# worker parado, e o limite de tentativas é contornável com X-Forwarded-For.

def _seg(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b'=').decode()


_RS256 = {'alg': 'RS256', 'kid': KID, 'typ': 'JWT'}
_BODY = _b64({'sub': SUB, 'aud': CLIENT_ID})
_SIG = _seg(b'assinatura-qualquer')
_NOT_UTF8 = _seg(bytes([0xFF, 0xFE, 0xFD]))
_DEEP = _seg(b'[' * 2500)


def _with_header(header) -> str:
    return f'{_b64(header)}.{_BODY}.{_SIG}'


NOT_A_GOOGLE_JWT = {
    'uma parte': 'isto-nao-e-um-jwt',
    'duas partes': f'{_b64(_RS256)}.{_BODY}',
    'quatro partes': f'{_b64(_RS256)}.{_BODY}.{_SIG}.{_SIG}',
    'assinatura vazia': f'{_b64(_RS256)}.{_BODY}.',
    'corpo vazio': f'{_b64(_RS256)}..{_SIG}',
    'cabeçalho vazio': f'.{_BODY}.{_SIG}',
    'caractere fora do base64url': f'{_b64(_RS256)}.{_BODY}.{_SIG}+/',
    'padding no meio': f'{_b64(_RS256)}==.{_BODY}.{_SIG}',
    'espaço': f' {_b64(_RS256)}.{_BODY}.{_SIG}',
    'cabeçalho não é base64': f'@@@@.{_BODY}.{_SIG}',
    'cabeçalho não é JSON': f'{_seg(b"nao-e-json")}.{_BODY}.{_SIG}',
    'cabeçalho não é UTF-8': f'{_NOT_UTF8}.{_BODY}.{_SIG}',
    'cabeçalho é lista': _with_header(['RS256', KID]),
    'cabeçalho aninhado fundo': f'{_DEEP}.{_BODY}.{_SIG}',
    'alg none': _with_header({'alg': 'none', 'kid': KID}),
    'alg HS256': _with_header({'alg': 'HS256', 'kid': KID}),
    'alg ES256': _with_header({'alg': 'ES256', 'kid': KID}),
    'alg em minúsculas': _with_header({'alg': 'rs256', 'kid': KID}),
    'sem alg': _with_header({'kid': KID}),
    'sem kid': _with_header({'alg': 'RS256'}),
    'kid número': _with_header({'alg': 'RS256', 'kid': 123}),
    'kid vazio': _with_header({'alg': 'RS256', 'kid': ''}),
    'kid lista': _with_header({'alg': 'RS256', 'kid': [KID]}),
}


@pytest.mark.django_db
@pytest.mark.parametrize('caso', list(NOT_A_GOOGLE_JWT))
def test_token_sem_forma_de_jwt_do_google_nao_vai_a_rede(caso, _ambiente):
    resp = _google(APIClient(), NOT_A_GOOGLE_JWT[caso])
    assert resp.status_code == 400
    assert resp.json() == NEUTRAL
    _assert_no_session(resp)
    _ambiente.assert_not_called()


def test_token_com_forma_de_jwt_do_google_passa_pelo_filtro(keys, _ambiente):
    """O filtro não recusa o token de verdade (senão o teste acima passaria
    por recusar tudo)."""
    identity = google_signin.verify_credential(make_credential(keys))
    assert identity.sub == SUB
    _ambiente.assert_called_once()


# ── Certificados do Google: cache por processo (revisão de segurança, G-03) ──

class _Clock:
    def __init__(self):
        self.now = 1_000.0

    def __call__(self) -> float:
        return self.now


class _FakeGoogle:
    """Transporte falso no lugar do urllib3: conta as idas à rede e devolve
    os certificados com o `Cache-Control` que o Google manda."""

    def __init__(self, public_pem: str):
        self.public_pem = public_pem
        self.calls = 0
        self.urls: list[str] = []
        self.cache_control: str | None = 'public, max-age=300, must-revalidate, no-transform'
        self.status = 200
        self.data: bytes | None = None
        self.error: Exception | None = None
        self.delay = 0.0
        self._lock = threading.Lock()

    def __call__(self, url, method='GET', body=None, headers=None, timeout=None, **kwargs):
        with self._lock:
            self.calls += 1
            self.urls.append(url)
        if self.delay:
            time.sleep(self.delay)
        if self.error is not None:
            raise self.error
        response_headers = {}
        if self.cache_control is not None:
            response_headers['Cache-Control'] = self.cache_control
        data = self.data
        if data is None:
            data = json.dumps({KID: self.public_pem}).encode()
        return SimpleNamespace(status=self.status, headers=response_headers, data=data)


@pytest.fixture
def certs(keys, monkeypatch, _ambiente):
    """Põe a função de verdade de volta no lugar do dublê e o cache na frente
    de um transporte falso, com o relógio na mão do teste."""
    clock = _Clock()
    fake = _FakeGoogle(keys['public'])
    monkeypatch.setattr(
        google_signin, '_REQUEST', google_signin._CertsCache(fake, clock=clock),
    )
    with mock.patch('google.oauth2.id_token._fetch_certs', _REAL_FETCH_CERTS):
        yield SimpleNamespace(google=fake, clock=clock)


def test_varios_lixos_seguidos_nao_vao_a_rede(certs):
    for credential in NOT_A_GOOGLE_JWT.values():
        with pytest.raises(google_signin.GoogleTokenError):
            google_signin.verify_credential(credential)
    assert certs.google.calls == 0


def test_varios_tokens_validos_seguidos_buscam_os_certificados_uma_vez(keys, certs):
    for i in range(5):
        identity = google_signin.verify_credential(make_credential(keys, sub=f'{SUB}{i}'))
        assert identity.sub == f'{SUB}{i}'
    assert certs.google.calls == 1
    assert certs.google.urls == ['https://www.googleapis.com/oauth2/v1/certs']


def test_depois_do_max_age_busca_os_certificados_de_novo(keys, certs):
    google_signin.verify_credential(make_credential(keys))
    certs.clock.now += 299
    google_signin.verify_credential(make_credential(keys))
    assert certs.google.calls == 1
    certs.clock.now += 2
    google_signin.verify_credential(make_credential(keys))
    assert certs.google.calls == 2


@pytest.mark.parametrize('cache_control, ttl', [
    (None, 'CERTS_DEFAULT_TTL_SECONDS'),
    ('no-cache', 'CERTS_DEFAULT_TTL_SECONDS'),
    ('public, max-age=abc', 'CERTS_DEFAULT_TTL_SECONDS'),
    ('public, max-age=0', 'CERTS_MIN_TTL_SECONDS'),
    ('public, max-age=999999999', 'CERTS_MAX_TTL_SECONDS'),
    ('public, max-age=21300, must-revalidate', 21300),
])
def test_validade_do_cache_vem_do_max_age_com_piso_e_teto(keys, certs, cache_control, ttl):
    if isinstance(ttl, str):
        ttl = getattr(google_signin, ttl)
    certs.google.cache_control = cache_control
    google_signin.verify_credential(make_credential(keys))
    certs.clock.now += ttl - 1
    google_signin.verify_credential(make_credential(keys))
    assert certs.google.calls == 1
    certs.clock.now += 2
    google_signin.verify_credential(make_credential(keys))
    assert certs.google.calls == 2


def test_piso_e_teto_do_cache():
    assert google_signin.CERTS_MIN_TTL_SECONDS == 60
    assert google_signin.CERTS_MAX_TTL_SECONDS == 24 * 3600
    assert google_signin.CERTS_FAILURE_TTL_SECONDS == 5


_FAILURES = {
    'sem rede': {'error': TransportError('sem rede')},
    'erro 500': {'status': 500},
    'corpo que não é JSON': {'data': b'<html>erro</html>'},
    'JSON que não é objeto': {'data': b'["a"]'},
    'objeto vazio': {'data': b'{}'},
}


@pytest.mark.django_db
@pytest.mark.parametrize('caso', list(_FAILURES))
def test_falha_ao_buscar_certificados_da_resposta_neutra_e_segura_a_rede(keys, certs, caso):
    for attr, value in _FAILURES[caso].items():
        setattr(certs.google, attr, value)
    resp = _google(APIClient(), make_credential(keys))
    assert resp.status_code == 400
    assert resp.json() == NEUTRAL
    _assert_no_session(resp)
    assert certs.google.calls == 1

    # Por alguns segundos a falha fica guardada: nada de nova ida à rede.
    certs.clock.now += google_signin.CERTS_FAILURE_TTL_SECONDS - 1
    with pytest.raises(google_signin.GoogleTokenError):
        google_signin.verify_credential(make_credential(keys))
    assert certs.google.calls == 1

    # Passado o prazo, tenta de novo; o Google voltou, então entra.
    certs.google.error, certs.google.status, certs.google.data = None, 200, None
    certs.clock.now += 2
    assert google_signin.verify_credential(make_credential(keys)).sub == SUB
    assert certs.google.calls == 2


def test_buscas_ao_mesmo_tempo_vao_a_rede_uma_vez(keys, certs):
    """O cache é seguro entre threads: quem chega durante a busca espera por
    ela em vez de abrir outra."""
    certs.google.delay = 0.05
    credential = make_credential(keys)
    barrier = threading.Barrier(8)
    errors: list[BaseException] = []

    def worker():
        barrier.wait()
        try:
            google_signin.verify_credential(credential)
        except BaseException as exc:  # noqa: BLE001
            errors.append(exc)

    threads = [threading.Thread(target=worker) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=10)
    assert errors == []
    assert certs.google.calls == 1


def test_so_a_url_dos_certificados_vai_para_o_cache(certs):
    transport = google_signin._REQUEST
    transport('https://exemplo.test/outra-coisa', method='GET')
    transport('https://exemplo.test/outra-coisa', method='GET')
    assert certs.google.calls == 2


def test_transporte_de_producao_usa_o_cache():
    assert isinstance(google_signin._REQUEST, google_signin._CertsCache)


def test_verificacao_usa_o_client_id_como_audience(settings, keys):
    """A biblioteca pula o `aud` se `audience` for None: o código nunca a
    chama sem o Client ID."""
    with mock.patch(
        'apps.users.google_signin.id_token.verify_oauth2_token',
        wraps=google_signin.id_token.verify_oauth2_token,
    ) as spy:
        google_signin.verify_credential(make_credential(keys))
    assert spy.call_args.kwargs['audience'] == CLIENT_ID

    settings.GOOGLE_OAUTH_CLIENT_ID = ''
    with mock.patch('apps.users.google_signin.id_token.verify_oauth2_token') as never:
        with pytest.raises(google_signin.GoogleTokenError):
            google_signin.verify_credential(make_credential(keys))
    never.assert_not_called()


# ── Caso 1: o `sub` já está ligado a uma conta ───────────────────────────────

@pytest.mark.django_db
def test_sub_ligado_entra_com_sessao_de_30_dias(keys, linked_reader):
    resp = _google(APIClient(), make_credential(keys, email=READER_EMAIL))
    assert resp.status_code == 200
    assert resp.json()['email'] == READER_EMAIL
    _assert_session_30_days(resp)
    assert User.objects.count() == 1


@pytest.mark.django_db
def test_sub_ligado_entra_mesmo_se_o_email_do_google_mudou(keys, linked_reader):
    resp = _google(APIClient(), make_credential(keys, email='outro@gmail.com'))
    assert resp.status_code == 200
    assert resp.json()['email'] == READER_EMAIL
    assert not User.objects.filter(email='outro@gmail.com').exists()


# ── Caso 2: nenhuma conta com esse e-mail ────────────────────────────────────

@pytest.mark.django_db
def test_conta_nova_e_de_leitor_sem_senha_e_entra(keys):
    resp = _google(APIClient(), make_credential(keys, email='Ana.Souza@Gmail.com'))
    assert resp.status_code == 201
    _assert_session_30_days(resp)

    user = User.objects.get(google_sub=SUB)
    assert user.email == 'ana.souza@gmail.com'
    assert user.role == User.Role.USER
    assert not user.is_staff and not user.is_superuser
    assert user.has_usable_password() is False
    assert (user.first_name, user.last_name) == ('Ana', 'Souza')
    assert resp.json()['email'] == 'ana.souza@gmail.com'


@pytest.mark.django_db
def test_conta_nova_nao_guarda_a_foto_do_google(keys):
    _google(APIClient(), make_credential(keys))
    user = User.objects.get(google_sub=SUB)
    assert not user.avatar


@pytest.mark.django_db
def test_conta_nova_grava_auditoria_sem_o_token(keys):
    credential = make_credential(keys)
    resp = _google(APIClient(), credential)
    user = User.objects.get(google_sub=SUB)

    row = AuditLog.objects.get(action='auth.google.signup')
    assert row.actor == user
    assert row.response_status == 201
    assert row.request_path == GOOGLE_URL
    dump = json.dumps({
        'target': row.target_repr, 'meta': row.metadata, 'ua': row.user_agent,
    })
    assert credential not in dump
    assert credential.split('.')[1] not in dump
    assert resp.status_code == 201


@pytest.mark.django_db
def test_nome_de_usuario_nao_expoe_o_email(keys):
    """O nome de usuário é público. Vem do nome (que já é público), nunca
    do e-mail: um pedaço do e-mail num perfil público ajudaria spam e
    phishing."""
    _google(APIClient(), make_credential(keys, email='segredo.pessoal.99@gmail.com'))
    username = User.objects.get(google_sub=SUB).username
    assert 'segredo' not in username and 'pessoal' not in username
    assert re.fullmatch(r'ana\.souza\.[0-9a-f]{4}', username)


@pytest.mark.parametrize(('given', 'family', 'name', 'prefix'), [
    ('Ana', 'Souza', 'Ana Souza', 'ana.souza.'),
    ('José', 'Ñúñez', 'José Ñúñez', 'jose.nunez.'),
    ('', '', 'Maria da Silva', 'maria.da.silva.'),
    ('', '', '', 'leitor.'),
    ('李', '', '李', 'leitor.'),
    ("O'Brien", 'Mc-Doe', '', 'obrien.mc.doe.'),
])
@pytest.mark.django_db
def test_gerar_nome_de_usuario(given, family, name, prefix):
    username = google_signin.generate_username(given, family, name)
    assert username.startswith(prefix)
    assert USERNAME_RE.match(username)
    assert len(username) <= 150
    # Passa pelo mesmo validador do cadastro (formato e unicidade).
    assert _validate_username(username) == username


@pytest.mark.django_db
def test_gerar_nome_de_usuario_com_nome_enorme():
    username = google_signin.generate_username('A' * 300, 'B' * 300, '')
    assert len(username) <= 50
    assert USERNAME_RE.match(username)


@pytest.mark.django_db
def test_gerar_nome_de_usuario_tenta_outro_sufixo_se_ja_existe(reader_user):
    reader_user.username = 'ana.souza.aaaa'
    reader_user.save(update_fields=['username'])
    with mock.patch(
        'apps.users.google_signin.secrets.token_hex',
        side_effect=['aaaa', 'bbbb'],
    ):
        assert google_signin.generate_username('Ana', 'Souza', '') == 'ana.souza.bbbb'


@pytest.mark.django_db
@pytest.mark.parametrize(('claims', 'first', 'last'), [
    ({'given_name': _DROP, 'family_name': _DROP, 'name': 'Ana'}, 'Ana', ''),
    ({'given_name': _DROP, 'family_name': _DROP, 'name': _DROP}, 'Leitor', ''),
    ({'given_name': 'X' * 400, 'family_name': 'Y' * 400}, 'X' * 150, 'Y' * 150),
])
def test_conta_nova_com_nome_incompleto(keys, claims, first, last):
    resp = _google(APIClient(), make_credential(keys, **claims))
    assert resp.status_code == 201
    user = User.objects.get(google_sub=SUB)
    assert (user.first_name, user.last_name) == (first, last)


@pytest.mark.django_db
def test_corrida_na_criacao_nao_da_500(keys, reader_user):
    """Outra requisição cria a conta entre a busca e a criação: o banco
    recusa (e-mail único) e a resposta é a neutra, não um 500."""
    with mock.patch('apps.users.google_signin.find_account', return_value=None):
        resp = _google(APIClient(), make_credential(keys, email=READER_EMAIL))
    assert resp.status_code == 400
    assert resp.json() == NEUTRAL
    _assert_no_session(resp)
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


# ── Caso 3: já existe conta com esse e-mail, sem Google ──────────────────────

@pytest.mark.django_db
def test_email_existente_pede_a_ligacao(keys, reader_user):
    resp = _google(APIClient(), make_credential(keys, email='LEITOR@Interpop.test'))
    assert resp.status_code == 409
    body = resp.json()
    assert body['code'] == 'link_required'
    assert body['email'] == READER_EMAIL
    assert body['link_token']
    _assert_no_session(resp)
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_email_ligado_a_outro_google_da_resposta_neutra(keys, reader_user):
    reader_user.google_sub = 'outro-sub'
    reader_user.save(update_fields=['google_sub'])
    resp = _google(APIClient(), make_credential(keys, email=READER_EMAIL))
    assert resp.status_code == 400
    assert resp.json() == NEUTRAL
    reader_user.refresh_from_db()
    assert reader_user.google_sub == 'outro-sub'


@pytest.mark.django_db
def test_duas_contas_com_o_mesmo_email_em_caixa_diferente_da_resposta_neutra(
    keys, reader_user,
):
    User.objects.create_user(
        email='LEITOR@interpop.test', password='x', username='outro.leitor',
        first_name='Outro', last_name='Leitor',
    )
    resp = _google(APIClient(), make_credential(keys, email=READER_EMAIL))
    assert resp.status_code == 400
    assert resp.json() == NEUTRAL


# ── Caso 4: conta banida ou desativada ───────────────────────────────────────

@pytest.mark.django_db
@pytest.mark.parametrize('ligada', [True, False])
def test_conta_banida_recebe_a_mensagem_do_login_por_senha(keys, reader_user, ligada):
    reader_user.is_banned = True
    if ligada:
        reader_user.google_sub = SUB
    reader_user.save()
    resp = _google(APIClient(), make_credential(keys, email=READER_EMAIL))
    assert resp.status_code == 400
    assert resp.json() == {'detail': 'Conta suspensa.'}
    _assert_no_session(resp)


@pytest.mark.django_db
@pytest.mark.parametrize('ligada', [True, False])
def test_conta_desativada_recebe_a_resposta_neutra(keys, reader_user, ligada):
    reader_user.is_active = False
    if ligada:
        reader_user.google_sub = SUB
    reader_user.save()
    resp = _google(APIClient(), make_credential(keys, email=READER_EMAIL))
    assert resp.status_code == 400
    assert resp.json() == NEUTRAL
    _assert_no_session(resp)


# ── Ligação (POST /auth/google/link/) ────────────────────────────────────────

def _link_token(client, keys, **claims):
    resp = _google(client, make_credential(keys, email=READER_EMAIL, **claims))
    assert resp.status_code == 409, resp.content
    return resp.json()['link_token']


@pytest.mark.django_db
def test_ligacao_com_a_senha_certa_liga_e_entra(keys, reader_user):
    client = APIClient()
    token = _link_token(client, keys)
    resp = _link(client, token)
    assert resp.status_code == 200
    assert resp.json()['email'] == READER_EMAIL
    _assert_session_30_days(resp)

    reader_user.refresh_from_db()
    assert reader_user.google_sub == SUB
    # A senha continua valendo (ADR-048: o Google é mais uma porta).
    assert reader_user.check_password(READER_PASSWORD)

    row = AuditLog.objects.get(action='auth.google.link')
    assert row.actor == reader_user
    assert token not in json.dumps(row.metadata) and token not in row.target_repr

    # Da próxima vez entra direto.
    again = _google(APIClient(), make_credential(keys, email=READER_EMAIL))
    assert again.status_code == 200


@pytest.mark.django_db
def test_ligacao_usa_o_remember_que_vem_no_link_token(reader_user):
    token = signing.dumps(
        {'sub': SUB, 'email': READER_EMAIL, 'uid': str(reader_user.pk), 'remember': False},
        salt=google_signin.LINK_SALT,
    )
    resp = _link(APIClient(), token)
    assert resp.status_code == 200
    refresh = resp.cookies[REFRESH_COOKIE]
    assert refresh['max-age'] == '' and refresh['expires'] == ''


@pytest.mark.django_db
def test_link_token_leva_sub_email_e_remember_e_vale_10_minutos(keys, reader_user):
    token = _link_token(APIClient(), keys)
    payload = signing.loads(token, salt=google_signin.LINK_SALT, max_age=600)
    assert payload == {
        'sub': SUB, 'email': READER_EMAIL, 'uid': str(reader_user.pk), 'remember': True,
    }
    assert google_signin.LINK_MAX_AGE == 600


@pytest.mark.django_db
def test_senha_errada_na_ligacao_conta_no_axes(keys, reader_user):
    from axes.models import AccessAttempt

    client = APIClient()
    token = _link_token(client, keys)
    resp = _link(client, token, password='SenhaErrada!2026')
    assert resp.status_code == 400
    assert resp.json() == {'detail': 'Senha incorreta.'}
    _assert_no_session(resp)
    attempt = AccessAttempt.objects.get()
    assert attempt.username == READER_EMAIL
    assert attempt.failures_since_start == 1
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_ligacao_bloqueada_pelo_axes_nao_liga_nem_com_a_senha_certa(
    settings, keys, reader_user,
):
    settings.AXES_FAILURE_LIMIT = 2
    client = APIClient()
    token = _link_token(client, keys)
    for _ in range(2):
        _link(client, token, password='SenhaErrada!2026')
    resp = _link(client, token)
    # Revisão de segurança, G-10: com a conta bloqueada, a senha certa não
    # pode ouvir "Senha incorreta." (que mente e convida a tentar de novo).
    assert resp.status_code == 429
    assert resp.json() == {'detail': 'Muitas tentativas. Tente de novo mais tarde.'}
    _assert_no_session(resp)
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_link_token_vencido_e_recusado(keys, reader_user):
    client = APIClient()
    with freeze_time() as clock:
        token = _link_token(client, keys)
        clock.tick(timedelta(seconds=601))
        resp = _link(client, token)
    assert resp.status_code == 400
    assert resp.json()['code'] == 'link_expired'
    _assert_no_session(resp)
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_link_token_adulterado_e_recusado(keys, reader_user):
    client = APIClient()
    token = _link_token(client, keys)
    payload, rest = token.split(':', 1)
    forged = signing.dumps(
        {'sub': 'sub-do-atacante', 'email': READER_EMAIL, 'uid': str(reader_user.pk), 'remember': True},
        salt=google_signin.LINK_SALT,
    ).split(':', 1)[0] + ':' + rest
    for bad in (forged, token[:-2] + ('AA' if not token.endswith('AA') else 'BB'), payload, ''):
        resp = _link(client, bad)
        assert resp.status_code == 400
        assert resp.json()['code'] == 'link_expired'
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_valor_assinado_com_outro_salt_nao_serve_de_link_token(reader_user):
    payload = {'sub': SUB, 'email': READER_EMAIL, 'uid': str(reader_user.pk), 'remember': True}
    for token in (signing.dumps(payload), signing.dumps(payload, salt='outro.salt')):
        resp = _link(APIClient(), token)
        assert resp.status_code == 400
        assert resp.json()['code'] == 'link_expired'
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_conta_apagada_depois_do_409_da_resposta_neutra(keys, reader_user):
    client = APIClient()
    token = _link_token(client, keys)
    reader_user.delete()
    resp = _link(client, token)
    assert resp.status_code == 400
    assert resp.json() == {'detail': LINK_NEUTRAL}


@pytest.mark.django_db
def test_conta_ja_ligada_depois_do_409_da_resposta_neutra(keys, reader_user):
    client = APIClient()
    token = _link_token(client, keys)
    User.objects.filter(pk=reader_user.pk).update(google_sub='ligada-no-meio-tempo')
    resp = _link(client, token)
    assert resp.status_code == 400
    assert resp.json() == {'detail': LINK_NEUTRAL}
    reader_user.refresh_from_db()
    assert reader_user.google_sub == 'ligada-no-meio-tempo'


@pytest.mark.django_db
def test_sub_ligado_a_outra_conta_depois_do_409_da_resposta_neutra(keys, reader_user, editor_user):
    client = APIClient()
    token = _link_token(client, keys)
    User.objects.filter(pk=editor_user.pk).update(google_sub=SUB)
    resp = _link(client, token)
    assert resp.status_code == 400
    assert resp.json() == {'detail': LINK_NEUTRAL}
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_email_da_conta_mudou_depois_do_409_da_resposta_neutra(keys, reader_user):
    client = APIClient()
    token = _link_token(client, keys)
    User.objects.filter(pk=reader_user.pk).update(email='novo@interpop.test')
    resp = _link(client, token)
    assert resp.status_code == 400
    assert resp.json() == {'detail': LINK_NEUTRAL}


@pytest.mark.django_db
def test_corrida_na_ligacao_nao_da_500(keys, reader_user, editor_user):
    """Outra conta ganha o mesmo `sub` entre a conferência e a gravação:
    o índice único recusa e a resposta é a neutra."""
    client = APIClient()
    token = _link_token(client, keys)
    User.objects.filter(pk=editor_user.pk).update(google_sub=SUB)
    with mock.patch('apps.users.google_signin.sub_taken', return_value=False):
        resp = _link(client, token)
    assert resp.status_code == 400
    assert resp.json() == {'detail': LINK_NEUTRAL}
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_conta_banida_na_ligacao_recebe_a_mensagem_do_login(keys, reader_user):
    client = APIClient()
    token = _link_token(client, keys)
    User.objects.filter(pk=reader_user.pk).update(is_banned=True)
    resp = _link(client, token)
    assert resp.status_code == 400
    assert resp.json() == {'detail': 'Conta suspensa.'}
    _assert_no_session(resp)
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


@pytest.mark.django_db
def test_conta_desativada_na_ligacao_parece_senha_errada(keys, reader_user):
    client = APIClient()
    token = _link_token(client, keys)
    User.objects.filter(pk=reader_user.pk).update(is_active=False)
    resp = _link(client, token)
    assert resp.status_code == 400
    assert resp.json() == {'detail': 'Senha incorreta.'}
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None


# ── Redefinir a senha desliga o Google (revisão de segurança, G-04) ─────────

RESET_CONFIRM_URL = '/api/v1/auth/password-reset/confirm/'


@pytest.mark.django_db
def test_redefinir_a_senha_desliga_o_google(keys, linked_reader):
    """Quem redefine a senha pelo e-mail retoma a conta. Se o Google ligado
    fosse de outra pessoa (quem tomou a conta e ligou o próprio Google),
    ele continuaria entrando depois do reset. Por isso o reset desliga o
    Google: para voltar a entrar com ele, é preciso ligar de novo, com a
    senha nova."""
    from apps.users.models import PasswordResetToken

    credential = make_credential(keys, email=READER_EMAIL)
    assert _google(APIClient(), credential).status_code == 200

    reset = PasswordResetToken.objects.create(user=linked_reader)
    resp = APIClient().post(
        RESET_CONFIRM_URL,
        data={'token': str(reset.token), 'new_password': 'OutraSenhaForte!2027'},
        format='json',
    )
    assert resp.status_code == 200, resp.content
    linked_reader.refresh_from_db()
    assert linked_reader.google_sub is None
    assert linked_reader.check_password('OutraSenhaForte!2027')

    again = _google(APIClient(), credential)
    assert again.status_code == 409
    assert again.json()['code'] == 'link_required'
    _assert_no_session(again)


@pytest.mark.django_db
def test_redefinir_a_senha_sem_google_nao_muda_nada_alem_da_senha(reader_user):
    from apps.users.models import PasswordResetToken

    reset = PasswordResetToken.objects.create(user=reader_user)
    resp = APIClient().post(
        RESET_CONFIRM_URL,
        data={'token': str(reset.token), 'new_password': 'OutraSenhaForte!2027'},
        format='json',
    )
    assert resp.status_code == 200, resp.content
    reader_user.refresh_from_db()
    assert reader_user.google_sub is None
    assert reader_user.check_password('OutraSenhaForte!2027')


@pytest.mark.django_db
@pytest.mark.parametrize('body', [
    {'link_token': 'x'},
    {'password': 'x'},
    {'link_token': 'x', 'password': ''},
    {'link_token': 1, 'password': 'x'},
    {'link_token': 'x', 'password': ['x']},
    ['x'],
])
def test_ligacao_com_corpo_malformado_da_400_sem_contar_no_axes(body):
    from axes.models import AccessAttempt

    resp = APIClient().post(LINK_URL, data=body, format='json')
    assert resp.status_code == 400
    assert not AccessAttempt.objects.exists()


# ── Migração: google_sub ─────────────────────────────────────────────────────

def test_campo_google_sub():
    field = User._meta.get_field('google_sub')
    assert field.unique and field.null and field.blank
    assert field.max_length == 255
    assert field.editable is False


@pytest.mark.django_db
def test_varias_contas_sem_google_convivem_com_o_indice_unico(reader_user, editor_user):
    assert User.objects.filter(google_sub__isnull=True).count() == 2


@pytest.mark.django_db
def test_google_sub_aparece_so_para_leitura_no_admin():
    from django.contrib import admin

    model_admin = admin.site._registry[User]
    assert 'google_sub' in model_admin.readonly_fields


@pytest.mark.django_db
def test_google_sub_e_unico_no_banco(linked_reader):
    from django.db import transaction

    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.create_user(
            email='x@interpop.test', password='x', username='x.y',
            first_name='X', last_name='Y', google_sub=SUB,
        )


@pytest.mark.django_db
def test_sub_nao_aparece_nas_respostas_da_api(keys):
    resp = _google(APIClient(), make_credential(keys))
    assert resp.status_code == 201
    assert SUB not in resp.content.decode()
    assert 'google_sub' not in resp.json()
