"""
Uma porta só para abrir sessão (Fatia 3b, ponto 1; ADR-049).

Hoje há quatro jeitos de entrar: senha, cadastro, Google e ligação do
Google. Todos têm de passar por `services.start_session`. Quando a Fatia A
do ADR-049 trocar essa função por `start_session_or_challenge`, o código do
app autenticador passa a valer para os quatro de uma vez, e o Google não
vira um atalho que pula a segunda etapa.

Dois testes garantem isso:
- uma varredura de todo o `backend/` (revisão de segurança do PR #79, G-13):
  fora de `apps/users/services.py` e das exceções listadas abaixo, com o
  motivo de cada uma, ninguém usa `issue_tokens_for_user`, `for_user`
  (`RefreshToken.for_user`), `_set_auth_cookies` nem `set_cookie`;
- um espião: as quatro rotas chamam `start_session`, com o `remember` certo.
"""
from __future__ import annotations

import ast
import time
from pathlib import Path
from unittest import mock

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from django.core.cache import cache
from google.auth import crypt
from google.auth import jwt as google_jwt
from rest_framework.test import APIClient

from apps.users import services

BACKEND_DIR = Path(__file__).resolve().parents[3]

# Nomes que emitem token de sessão ou gravam cookie. `for_user` pega
# `RefreshToken.for_user` e `AccessToken.for_user`; `set_cookie` e
# `set_signed_cookie` pegam qualquer cookie gravado à mão numa resposta.
FORBIDDEN = frozenset({
    'issue_tokens_for_user',
    'for_user',
    '_set_auth_cookies',
    'set_cookie',
    'set_signed_cookie',
})

# Quem pode usar esses nomes, e por quê. Caminhos relativos a `backend/`.
# Para pôr mais alguém aqui, o motivo tem de dizer por que essa porta não
# precisa passar por `start_session` (e pela segunda etapa do ADR-049).
EXCEPTIONS = {
    'apps/users/services.py': (
        'é a porta: start_session e as funções que ela usa '
        '(e rotate_refresh_token; ver a nota da Fatia A no ADR-049)'
    ),
    'conftest.py': 'fixtures de teste; não roda em produção',
}
EXCEPTION_DIRS = {
    'tests': 'testes exercitam a porta e montam tokens; não rodam em produção',
}

# Pastas que não são código do projeto.
NOT_PROJECT_CODE = {'.venv', 'node_modules', '__pycache__', 'media', 'staticfiles'}


def _references(tree: ast.AST) -> list[int]:
    lines = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id in FORBIDDEN:
            lines.append(node.lineno)
        elif isinstance(node, ast.Attribute) and node.attr in FORBIDDEN:
            lines.append(node.lineno)
        elif isinstance(node, ast.ImportFrom):
            if any(alias.name in FORBIDDEN for alias in node.names):
                lines.append(node.lineno)
    return sorted(set(lines))


def _project_files():
    for path in sorted(BACKEND_DIR.rglob('*.py')):
        parts = path.relative_to(BACKEND_DIR).parts
        if any(p in NOT_PROJECT_CODE or p.startswith('.') for p in parts[:-1]):
            continue
        yield path


def _is_exception(rel: Path) -> bool:
    return rel.as_posix() in EXCEPTIONS or any(p in EXCEPTION_DIRS for p in rel.parts[:-1])


def test_ninguem_fora_de_services_emite_tokens_ou_cookies_de_sessao():
    offenders = []
    for path in _project_files():
        rel = path.relative_to(BACKEND_DIR)
        if _is_exception(rel):
            continue
        lines = _references(ast.parse(path.read_text(), filename=str(path)))
        offenders += [f'{rel.as_posix()}:{n}' for n in lines]
    assert offenders == [], (
        'Abrir sessão é com services.start_session (ADR-049, Fatia A), não '
        f'emitindo token ou gravando cookie à mão: {offenders}'
    )


def test_a_varredura_cobre_o_backend_inteiro():
    """Pega `config/`, `manage.py` e scripts da raiz, não só `apps/`; e as
    exceções existem de verdade (uma exceção velha não esconde nada)."""
    scanned = {p.relative_to(BACKEND_DIR).as_posix() for p in _project_files()}
    assert 'config/urls.py' in scanned
    assert 'manage.py' in scanned
    assert 'apps/users/views.py' in scanned
    assert not any(s.startswith('.venv/') for s in scanned)
    for rel in EXCEPTIONS:
        assert (BACKEND_DIR / rel).is_file(), rel
    services = BACKEND_DIR / 'apps' / 'users' / 'services.py'
    assert _references(ast.parse(services.read_text())), (
        'services.py deveria usar os nomes vigiados; se não usa, a varredura '
        'perdeu o alvo'
    )


def test_a_varredura_enxerga_cada_jeito_de_abrir_sessao():
    """Garante que o teste acima não passa por não achar nada."""
    code = (
        'from apps.users.services import issue_tokens_for_user\n'   # 1
        'import apps.users.services as s\n'                         # 2
        's.issue_tokens_for_user(u, r)\n'                           # 3
        'refresh = RefreshToken.for_user(u)\n'                      # 4
        'resp.set_cookie("refresh_token", str(refresh))\n'          # 5
        'from apps.users.services import _set_auth_cookies\n'       # 6
        's._set_auth_cookies(resp, a, r)\n'                         # 7
        'resp.set_signed_cookie("x", "y")\n'                        # 8
        'ok = start_session(request, u, remember=True)\n'           # 9
    )
    assert _references(ast.parse(code)) == [1, 3, 4, 5, 6, 7, 8]


# ── Espião nas quatro rotas ──────────────────────────────────────────────────

CLIENT_ID = 'teste-cliente.apps.googleusercontent.com'
KID = 'chave-de-teste'


@pytest.fixture
def google(settings):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    private_pem = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    )
    public_pem = key.public_key().public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode()
    settings.GOOGLE_OAUTH_CLIENT_ID = CLIENT_ID
    cache.clear()

    def credential(email: str) -> str:
        now = int(time.time())
        payload = {
            'iss': 'accounts.google.com', 'aud': CLIENT_ID, 'sub': 'sub-espiao',
            'email': email, 'email_verified': True,
            'given_name': 'Ana', 'family_name': 'Souza',
            'iat': now, 'exp': now + 600,
        }
        signer = crypt.RSASigner.from_string(private_pem, key_id=KID)
        return google_jwt.encode(signer, payload, key_id=KID).decode()

    with mock.patch(
        'google.oauth2.id_token._fetch_certs', return_value={KID: public_pem},
    ):
        yield credential
    cache.clear()


@pytest.fixture
def spy():
    with mock.patch(
        'apps.users.views.start_session', wraps=services.start_session,
    ) as spy:
        yield spy


def _remember(spy) -> bool:
    spy.assert_called_once()
    return spy.call_args.kwargs['remember']


@pytest.mark.django_db
def test_login_por_senha_passa_por_start_session(reader_user, spy):
    resp = APIClient().post(
        '/api/v1/auth/login/',
        {'email': 'leitor@interpop.test', 'password': 'SenhaForte!2026'},
        format='json',
    )
    assert resp.status_code == 200
    assert _remember(spy) is False


@pytest.mark.django_db
def test_cadastro_passa_por_start_session(spy):
    resp = APIClient().post(
        '/api/v1/auth/register/',
        {
            'email': 'nova@interpop.test', 'username': 'nova.leitora',
            'first_name': 'Nova', 'last_name': 'Leitora',
            'password': 'Interpop#2026x', 'password2': 'Interpop#2026x',
        },
        format='json',
    )
    assert resp.status_code == 201
    assert _remember(spy) is True


@pytest.mark.django_db
def test_google_passa_por_start_session(google, spy):
    resp = APIClient().post(
        '/api/v1/auth/google/', {'credential': google('nova@gmail.com')}, format='json',
    )
    assert resp.status_code == 201
    assert _remember(spy) is True


@pytest.mark.django_db
def test_ligacao_do_google_passa_por_start_session(google, reader_user, spy):
    client = APIClient()
    first = client.post(
        '/api/v1/auth/google/', {'credential': google('leitor@interpop.test')}, format='json',
    )
    assert first.status_code == 409
    spy.assert_not_called()
    resp = client.post(
        '/api/v1/auth/google/link/',
        {'link_token': first.json()['link_token'], 'password': 'SenhaForte!2026'},
        format='json',
    )
    assert resp.status_code == 200
    assert _remember(spy) is True
