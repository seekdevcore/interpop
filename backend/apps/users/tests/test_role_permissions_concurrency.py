"""
Duas mudanças ao mesmo tempo na mesma célula de permissão (ADR-054).

O SQLite serializa as escritas, então a disputa só existe no PostgreSQL, que é
o banco da produção. Fora dele estes testes são pulados.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.apps import apps
from django.contrib.auth import get_user_model
from django.db import connection
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.users.models import RolePermission

User = get_user_model()

URL = '/api/v1/auth/permissions/'
CODE = 'articles.edit_others'  # começa desligada para o editor
ROUNDS = 15

pytestmark = [
    pytest.mark.requires_postgres,
    # `available_apps` faz a limpeza usar TRUNCATE ... CASCADE: a search_index
    # nasce de SQL próprio, o Django não a conhece e ela aponta para articles.
    pytest.mark.django_db(
        transaction=True, available_apps=[app.name for app in apps.get_app_configs()],
    ),
    pytest.mark.skipif(
        connection.vendor != 'postgresql', reason='a disputa só existe no PostgreSQL',
    ),
]


def _change_together(people, values):
    """Cada pessoa pede o seu valor; as requisições partem juntas."""
    start = Barrier(len(people))

    def ask(person, value):
        try:
            client = APIClient()
            client.force_authenticate(person)
            start.wait(timeout=10)
            return client.patch(
                URL, {'role': 'editor', 'permission': CODE, 'allowed': value}, format='json',
            ).status_code
        finally:
            connection.close()

    with ThreadPoolExecutor(len(people)) as pool:
        return list(pool.map(ask, people, values))


def _trail():
    logs = AuditLog.objects.filter(action='role_permission.change').order_by('id')
    return [(log.metadata['before'], log.metadata['after']) for log in logs]


@pytest.fixture
def staff():
    return [
        User.objects.create_user(
            username=f'admin{n}', email=f'admin{n}@interpop.test', password=None, role='admin',
        )
        for n in range(4)
    ]


def test_same_change_twice_is_recorded_once(staff):
    for _ in range(ROUNDS):
        RolePermission.objects.all().delete()
        AuditLog.objects.all().delete()

        assert _change_together(staff, [True] * 4) == [200] * 4

        assert RolePermission.objects.get().allowed is True
        assert _trail() == [(False, True)]


def test_opposite_changes_leave_a_trail_without_gaps(staff):
    for _ in range(ROUNDS):
        RolePermission.objects.all().delete()
        AuditLog.objects.all().delete()

        assert _change_together(staff, [True, False, True, False]) == [200] * 4

        value = False
        for before, after in _trail():
            assert (before, after) == (value, not value)
            value = after
        row = RolePermission.objects.filter(role='editor', permission=CODE).first()
        assert (row.allowed if row else False) is value
