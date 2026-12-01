"""
"Lembrar de mim" no login (réplica animada, Fatia 3; plano D2).

Marcado (`remember: true`), os dois cookies duram como hoje: o de acesso,
o tempo do access token; o de sessão (refresh), 30 dias. Desmarcado ou
ausente, os dois viram cookies de sessão do navegador: sem `Max-Age` e sem
`Expires`, somem quando o navegador fecha.

A escolha vai dentro do refresh token (claim `remember`, assinada), e não
num cookie à parte: a rotação lê a claim do token velho e a repete no novo.
Sem isso, o primeiro refresh (a cada 30 min de uso) devolveria um cookie de
30 dias e desfaria o "não lembrar". Token emitido antes desta mudança não
tem a claim e continua persistente, como era.

Os testes batem nos endpoints reais (view + serializer + service), como em
test_auth_flow.py. O jar do test client manda todos os cookies em toda
requisição, então o refresh recebe o cookie gravado pelo login.
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from django.conf import settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken

REFRESH_COOKIE = 'refresh_token'
ACCESS_COOKIE = 'access_token'
REFRESH_PATH = '/api/v1/auth/refresh/'

LOGIN_URL = '/api/v1/auth/login/'
LOGOUT_URL = '/api/v1/auth/logout/'
ME_URL = '/api/v1/auth/me/'
REFRESH_URL = '/api/v1/auth/refresh/'
REGISTER_URL = '/api/v1/auth/register/'

EMAIL = 'leitor@interpop.test'
PASSWORD = 'SenhaForte!2026'

REFRESH_SECONDS = int(settings.SIMPLE_JWT['REFRESH_TOKEN_LIFETIME'].total_seconds())
ACCESS_SECONDS = int(settings.SIMPLE_JWT['ACCESS_TOKEN_LIFETIME'].total_seconds())


def _login(client, **extra):
    body = {'email': EMAIL, 'password': PASSWORD, **extra}
    return client.post(LOGIN_URL, data=body, format='json')


def _is_session_cookie(morsel) -> bool:
    """Cookie de sessão do navegador: sem Max-Age e sem Expires."""
    return morsel['max-age'] == '' and morsel['expires'] == ''


def _assert_persistent(resp):
    access = resp.cookies[ACCESS_COOKIE]
    refresh = resp.cookies[REFRESH_COOKIE]
    assert int(access['max-age']) == ACCESS_SECONDS
    assert int(refresh['max-age']) == REFRESH_SECONDS
    assert access['expires'] != ''
    assert refresh['expires'] != ''


def _assert_session_only(resp):
    for name in (ACCESS_COOKIE, REFRESH_COOKIE):
        morsel = resp.cookies[name]
        assert morsel.value, f'{name} deveria ter valor'
        assert _is_session_cookie(morsel), (
            f'{name} deveria ser cookie de sessão (sem Max-Age/Expires), '
            f"veio max-age={morsel['max-age']!r} expires={morsel['expires']!r}"
        )


def _claim(resp) -> object:
    raw = resp.cookies[REFRESH_COOKIE].value
    return RefreshToken(raw).get('remember', 'ausente')


# ── Login ─────────────────────────────────────────────────────────────────────

def test_login_lembrar_marcado_grava_cookies_persistentes(reader_user):
    resp = _login(APIClient(), remember=True)
    assert resp.status_code == 200
    _assert_persistent(resp)
    assert _claim(resp) is True


def test_login_lembrar_desmarcado_grava_cookies_de_sessao(reader_user):
    resp = _login(APIClient(), remember=False)
    assert resp.status_code == 200
    _assert_session_only(resp)
    assert _claim(resp) is False


def test_login_sem_remember_vale_como_desmarcado(reader_user):
    resp = _login(APIClient())
    assert resp.status_code == 200
    _assert_session_only(resp)
    assert _claim(resp) is False


def test_login_remember_texto_booleano_e_aceito(reader_user):
    """O BooleanField do DRF aceita "true"/"false" (form-data, curl)."""
    resp = _login(APIClient(), remember='true')
    assert resp.status_code == 200
    _assert_persistent(resp)


@pytest.mark.parametrize('valor', ['talvez', 2, [], {'a': 1}, None])
def test_login_remember_invalido_da_400_sem_cookie_e_sem_falha_no_axes(reader_user, valor):
    """Valor que não é booleano: 400 do serializer, com a senha certa.

    A validação do campo vem antes do `validate()`, então o `authenticate`
    nem roda: nada de cookie e nada de tentativa contada no django-axes.
    """
    from axes.models import AccessAttempt

    resp = _login(APIClient(), remember=valor)
    assert resp.status_code == 400
    assert 'remember' in resp.json()
    assert REFRESH_COOKIE not in resp.cookies
    assert ACCESS_COOKIE not in resp.cookies
    assert not AccessAttempt.objects.exists()


def test_login_senha_errada_continua_400_com_remember(reader_user):
    resp = _login(APIClient(), remember=True, password='SenhaErrada123!')
    assert resp.status_code == 400
    assert REFRESH_COOKIE not in resp.cookies


# ── Renovação (rotação do refresh) ───────────────────────────────────────────

def test_refresh_depois_de_login_desmarcado_continua_cookie_de_sessao(reader_user):
    client = APIClient()
    assert _login(client, remember=False).status_code == 200

    resp = client.post(REFRESH_URL)
    assert resp.status_code == 200
    _assert_session_only(resp)
    assert _claim(resp) is False


def test_refresh_depois_de_login_marcado_continua_persistente(reader_user):
    client = APIClient()
    assert _login(client, remember=True).status_code == 200

    resp = client.post(REFRESH_URL)
    assert resp.status_code == 200
    _assert_persistent(resp)
    assert _claim(resp) is True


def test_varias_renovacoes_seguidas_nao_perdem_a_escolha(reader_user):
    client = APIClient()
    assert _login(client, remember=False).status_code == 200
    for _ in range(3):
        resp = client.post(REFRESH_URL)
        assert resp.status_code == 200
        _assert_session_only(resp)
    # O cookie novo continua valendo para /me (o access também foi trocado).
    assert client.get(ME_URL).status_code == 200


def test_refresh_token_antigo_sem_claim_continua_persistente(reader_user):
    """Sessão aberta antes do deploy: sem claim, vale o comportamento antigo."""
    legacy = RefreshToken.for_user(reader_user)
    assert 'remember' not in legacy.payload
    client = APIClient()
    client.cookies[REFRESH_COOKIE] = str(legacy)

    resp = client.post(REFRESH_URL)
    assert resp.status_code == 200
    _assert_persistent(resp)
    assert _claim(resp) is True


def test_refresh_token_velho_vai_para_a_blacklist_na_rotacao(reader_user):
    client = APIClient()
    login = _login(client, remember=False)
    old_jti = RefreshToken(login.cookies[REFRESH_COOKIE].value)['jti']

    assert client.post(REFRESH_URL).status_code == 200
    assert BlacklistedToken.objects.filter(token__jti=old_jti).exists()


def test_claim_remember_nao_pode_ser_trocada_pelo_cliente(reader_user):
    """A claim vive dentro do JWT assinado: mexer no payload invalida o token."""
    import base64
    import json

    client = APIClient()
    raw = _login(client, remember=False).cookies[REFRESH_COOKIE].value
    header, payload, signature = raw.split('.')
    data = json.loads(base64.urlsafe_b64decode(payload + '=' * (-len(payload) % 4)))
    data['remember'] = True
    forged = base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip('=')

    other = APIClient()
    other.cookies[REFRESH_COOKIE] = f'{header}.{forged}.{signature}'
    assert other.post(REFRESH_URL).status_code == 401


# ── Saída e cadastro ─────────────────────────────────────────────────────────

@pytest.mark.parametrize('remember', [True, False])
def test_logout_apaga_os_dois_cookies_no_mesmo_path(reader_user, remember):
    client = APIClient()
    assert _login(client, remember=remember).status_code == 200

    resp = client.post(LOGOUT_URL)
    assert resp.status_code == 200
    access = resp.cookies[ACCESS_COOKIE]
    refresh = resp.cookies[REFRESH_COOKIE]
    assert access['max-age'] == 0 and access.value == ''
    assert refresh['max-age'] == 0 and refresh.value == ''
    assert access['path'] == '/'
    assert refresh['path'] == REFRESH_PATH


def test_login_grava_cookies_nos_mesmos_paths_do_logout(reader_user):
    resp = _login(APIClient(), remember=False)
    assert resp.cookies[ACCESS_COOKIE]['path'] == '/'
    assert resp.cookies[REFRESH_COOKIE]['path'] == REFRESH_PATH
    assert resp.cookies[ACCESS_COOKIE]['httponly'] is True
    assert resp.cookies[REFRESH_COOKIE]['httponly'] is True


def test_cadastro_continua_com_sessao_de_30_dias(db):
    """O cadastro não tem a caixa: segue persistente, como antes."""
    resp = APIClient().post(REGISTER_URL, data={
        'email': 'nova@interpop.test',
        'username': 'nova.leitora',
        'first_name': 'Nova',
        'last_name': 'Leitora',
        'password': 'SenhaForte!2026',
        'password2': 'SenhaForte!2026',
    }, format='json')
    assert resp.status_code == 201
    _assert_persistent(resp)


def test_lifetimes_esperados_pelo_plano():
    """D2: marcado mantém os 30 dias de hoje."""
    assert settings.SIMPLE_JWT['REFRESH_TOKEN_LIFETIME'] == timedelta(days=30)
