"""
A demo do site (`src/mocks`) usa as mesmas permissões e travas do backend.

A demo não chama o Django: lê `src/mocks/demo/permissionCatalog.json`. Este
teste monta esse arquivo a partir de `permission_catalog.py` e compara. Se você
mudou o catálogo, copie para o JSON o que o pytest apontar como diferente.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from apps.users import access
from apps.users.permission_catalog import (
    GROUPS,
    PERMISSIONS,
    ROLES,
    lock_reason,
    lock_reason_for,
)

DEMO_CATALOG = (
    Path(__file__).resolve().parents[4]
    / 'src' / 'mocks' / 'demo' / 'permissionCatalog.json'
)


def _catalog() -> dict:
    return {
        'roles': [{'key': role.value, 'label': str(role.label)} for role in ROLES],
        'groups': [
            {
                'key': group.key,
                'label': group.label,
                'description': group.description,
                'permissions': [
                    {
                        'key': code,
                        'label': permission.label,
                        'needs_panel': permission.needs_panel,
                        'initial': [r.value for r in ROLES if r in permission.initial],
                        'locks': {
                            r.value: reason
                            for r in ROLES if (reason := lock_reason(r, code))
                        },
                    }
                    for code, permission in group.permissions.items()
                ],
            }
            for group in GROUPS
        ],
    }


@pytest.fixture(scope='module')
def demo() -> dict:
    return json.loads(DEMO_CATALOG.read_text(encoding='utf-8'))


def test_a_demo_tem_os_mesmos_cargos_permissoes_e_travas(demo):
    assert {key: demo[key] for key in ('roles', 'groups')} == _catalog()


def test_a_demo_recusa_com_as_mesmas_frases(demo, db, admin_user, dev_user):
    """As duas recusas que dependem de quem está mudando."""
    free = next(code for code in PERMISSIONS if lock_reason('admin', code) is None)
    assert lock_reason_for(dev_user, 'admin', free) is None
    assert demo['refusals'] == {
        'admin_column': lock_reason_for(admin_user, 'admin', free),
        'cannot_grant': access._grant_refusal(admin_user, 'bans.apply_admin'),
    }
