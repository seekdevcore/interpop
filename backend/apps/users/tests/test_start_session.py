"""
Uma porta só para abrir sessão (Fatia 3b, ponto 1; ADR-049).

Hoje há quatro jeitos de entrar: senha, cadastro, Google e ligação do
Google. Todos têm de passar por `services.start_session`. Quando a Fatia A
do ADR-049 trocar essa função por `start_session_or_challenge`, o código do
app autenticador passa a valer para os quatro de uma vez, e o Google não
vira um atalho que pula a segunda etapa.

Dois testes garantem isso:
- uma varredura do código: fora de `apps/users/services.py` (e dos testes),
  ninguém chama nem importa `issue_tokens_for_user`;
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

APPS_DIR = Path(__file__).resolve().parents[2]
SERVICES = APPS_DIR / 'users' / 'services.py'
FORBIDDEN = 'issue_tokens_for_user'


def _references(tree: ast.AST) -> list[int]:
    lines = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id == FORBIDDEN:
            lines.append(node.lineno)
        elif isinstance(node, ast.Attribute) and node.attr == FORBIDDEN:
            lines.append(node.lineno)
        elif isinstance(node, ast.ImportFrom):
            if any(alias.name == FORBIDDEN for alias in node.names):
                lines.append(node.lineno)
    return lines


def test_ninguem_fora_de_services_emite_tokens_direto():
    offenders = []
    for path in sorted(APPS_DIR.rglob('*.py')):
        if path == SERVICES or 'tests' in path.parts or 'migrations' in path.parts:
            continue
        lines = _references(ast.parse(path.read_text(), filename=str(path)))
        offenders += [f'{path.relative_to(APPS_DIR)}:{n}' for n in lines]
    assert offenders == [], (
        'Abrir sessão é com services.start_session (ADR-049, Fatia A), '
        f'não com {FORBIDDEN}: {offenders}'
    )


def test_a_varredura_enxerga_uma_chamada_direta():
    """Garante que o teste acima não passa por não achar nada."""
    code = (
        'from apps.users.services import issue_tokens_for_user\n'
        'import apps.users.services as s\n'
        's.issue_tokens_for_user(u, r)\n'
    )
    assert _references(ast.parse(code)) == [1, 3]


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
