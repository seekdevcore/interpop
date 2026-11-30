"""
O e-mail do próprio usuário nas respostas de /me, login e cadastro.

Bug: /perfil mostrava o campo "E-mail" sempre vazio, e o menu do usuário
também não exibia o e-mail. As três views respondiam com
UserPublicSerializer, que não tem `email`, e esse serializer não pode
ganhar o campo porque aparece aninhado como autor de artigos, comentários
e moderação (vazaria o e-mail de qualquer autor).

A correção é um serializer só para o próprio usuário (UserMeSerializer).
Estes testes fixam as duas metades: o dono vê o próprio e-mail, e o
serializer público continua sem ele.
"""
from __future__ import annotations

import pytest

from apps.users.serializers import UserPublicSerializer

LOGIN_URL = '/api/v1/auth/login/'
ME_URL = '/api/v1/auth/me/'
REGISTER_URL = '/api/v1/auth/register/'


@pytest.mark.django_db
def test_get_me_includes_own_email(reader_user, authed_client_factory):
    api = authed_client_factory(reader_user)
    resp = api.get(ME_URL)
    assert resp.status_code == 200
    assert resp.json()['email'] == reader_user.email


@pytest.mark.django_db
def test_patch_me_response_includes_own_email(reader_user, authed_client_factory):
    api = authed_client_factory(reader_user)
    resp = api.patch(ME_URL, {'bio': 'Leio sobre K-pop.'}, format='json')
    assert resp.status_code == 200, resp.content
    assert resp.json()['email'] == reader_user.email


@pytest.mark.django_db
def test_patch_me_cannot_change_email(reader_user, authed_client_factory):
    """Trocar e-mail exige confirmação por e-mail (fluxo fora do MVP)."""
    api = authed_client_factory(reader_user)
    original = reader_user.email
    resp = api.patch(ME_URL, {'email': 'outro@interpop.test'}, format='json')
    assert resp.status_code == 200, resp.content
    reader_user.refresh_from_db()
    assert reader_user.email == original
    assert resp.json()['email'] == original


def test_login_response_includes_own_email(reader_user, client):
    resp = client.post(LOGIN_URL, data={
        'email': 'leitor@interpop.test',
        'password': 'SenhaForte!2026',
    }, content_type='application/json')
    assert resp.status_code == 200
    assert resp.json()['email'] == 'leitor@interpop.test'


def test_register_response_includes_own_email(db, client):
    resp = client.post(REGISTER_URL, data={
        'email': 'nova@interpop.test',
        'username': 'nova_leitora',
        'first_name': 'Nova',
        'last_name': 'Leitora',
        'password': 'SenhaForte!2026',
        'password2': 'SenhaForte!2026',
    }, content_type='application/json')
    assert resp.status_code == 201, resp.content
    assert resp.json()['email'] == 'nova@interpop.test'


def test_public_serializer_never_exposes_email(reader_user):
    """Aninhado como autor em artigos e comentários: e-mail fica de fora."""
    assert 'email' not in UserPublicSerializer(reader_user).data
