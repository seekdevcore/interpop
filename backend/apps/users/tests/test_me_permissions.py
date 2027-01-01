"""
A lista de permissões na sessão (fatia 10d-2, ADR-054).

`/auth/me/`, o login e o cadastro dizem o que a pessoa pode, para o site
mostrar só os botões que o servidor aceita. A lista sai de `user_can`, a mesma
função que os endpoints consultam: já conta o "Entrar no Painel" e sai vazia
para conta suspensa.

`UserPublicSerializer` aparece como autor em matérias e comentários e não pode
levar a lista.
"""
from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.users.models import RolePermission
from apps.users.serializers import (
    UserAdminSerializer,
    UserPublicSerializer,
    UserStaffSerializer,
)

User = get_user_model()

ME_URL = '/api/v1/auth/me/'
LOGIN_URL = '/api/v1/auth/login/'
REGISTER_URL = '/api/v1/auth/register/'

READER = ['comments.create', 'comments.delete_own']
EDITOR = [
    *READER,
    'users.view', 'bans.request',
    'articles.create', 'articles.manage_own',
    'panel.access',
]
ADMIN = [
    *READER, 'comments.delete_others',
    'users.view', 'users.view_email',
    'bans.request', 'bans.review', 'bans.apply',
    'articles.create', 'articles.manage_own',
    'articles.edit_others', 'articles.delete_others', 'articles.review',
    'panel.access', 'metrics.view', 'permissions.manage',
]
INITIAL = {
    'user': READER,
    'editor': EDITOR,
    'admin': ADMIN,
    'dev': [*ADMIN, 'bans.apply_admin'],
}


@pytest.fixture(autouse=True)
def _clear_throttle_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def me(db, authed_client_factory):
    """O que `/auth/me/` responde para uma pessoa do cargo."""
    def _me(role, **extra):
        person = User.objects.create_user(
            username=f'sessao.{role}', email=f'sessao.{role}@interpop.test',
            password=None, first_name='Sessão', last_name='Teste', role=role,
            **extra,
        )
        response = authed_client_factory(person).get(ME_URL)
        assert response.status_code == 200, response.content
        return response.json()
    return _me


@pytest.mark.parametrize('role', list(INITIAL))
def test_me_traz_as_permissoes_do_cargo(me, role):
    assert sorted(me(role)['permissions']) == sorted(INITIAL[role])


def test_a_mudanca_feita_no_site_aparece_na_sessao(me):
    RolePermission.objects.create(
        role='editor', permission='articles.edit_others', allowed=True,
    )
    RolePermission.objects.create(
        role='editor', permission='bans.request', allowed=False,
    )
    permissions = me('editor')['permissions']
    assert 'articles.edit_others' in permissions
    assert 'bans.request' not in permissions


def test_sem_entrar_no_painel_as_permissoes_do_painel_nao_valem(me):
    RolePermission.objects.create(
        role='editor', permission='panel.access', allowed=False,
    )
    assert sorted(me('editor')['permissions']) == sorted(
        [*READER, 'articles.create', 'articles.manage_own'],
    )


@pytest.mark.parametrize('role', list(INITIAL))
def test_conta_suspensa_recebe_lista_vazia(me, role):
    assert me(role, is_banned=True)['permissions'] == []


def test_a_resposta_do_perfil_salvo_tambem_traz_a_lista(
    editor_user, authed_client_factory,
):
    response = authed_client_factory(editor_user).patch(
        ME_URL, {'bio': 'Escrevo sobre cinema.'}, format='json',
    )
    assert response.status_code == 200, response.content
    assert sorted(response.json()['permissions']) == sorted(EDITOR)


def test_ninguem_muda_a_propria_lista_pelo_perfil(
    reader_user, authed_client_factory,
):
    api = authed_client_factory(reader_user)
    response = api.patch(
        ME_URL, {'permissions': ['permissions.manage']}, format='json',
    )
    assert response.status_code == 200, response.content
    assert sorted(response.json()['permissions']) == sorted(READER)
    assert not RolePermission.objects.exists()


def test_login_e_cadastro_ja_trazem_a_lista(db, api_client):
    password = 'SenhaForte!2026'
    registered = api_client.post(REGISTER_URL, {
        'username': 'pessoa.nova', 'email': 'pessoa.nova@interpop.test',
        'first_name': 'Pessoa', 'last_name': 'Nova',
        'password': password, 'password2': password,
    }, format='json')
    assert registered.status_code == 201, registered.content
    assert sorted(registered.json()['permissions']) == sorted(READER)

    logged = api_client.post(LOGIN_URL, {
        'email': 'pessoa.nova@interpop.test', 'password': password,
    }, format='json')
    assert logged.status_code == 200, logged.content
    assert sorted(logged.json()['permissions']) == sorted(READER)


def test_a_lista_custa_uma_leitura_da_tabela(admin_user, authed_client_factory):
    api = authed_client_factory(admin_user)
    with CaptureQueriesContext(connection) as queries:
        api.get(ME_URL)
    reads = [q for q in queries if 'role_permissions' in q['sql']]
    assert len(reads) == 1


@pytest.mark.parametrize('serializer', [
    UserPublicSerializer, UserStaffSerializer, UserAdminSerializer,
])
def test_a_lista_nao_sai_em_quem_aparece_para_os_outros(serializer, admin_user):
    assert 'permissions' not in serializer(admin_user).data
