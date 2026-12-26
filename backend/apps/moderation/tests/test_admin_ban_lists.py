"""
Listas de banidos e de pedidos no Painel (Fatia 10b, P9): busca nos pedidos
com a regra do U11 (editor não busca por e-mail) e paginação estável.
"""
from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.moderation.models import Ban, BanRequest

User = get_user_model()

REQUESTS_URL = '/api/v1/moderation/ban-requests/'
BANS_URL = '/api/v1/moderation/bans/'


def _person(first, last, username, email):
    return User.objects.create_user(
        username=username, email=email, password='SenhaForte!2026',
        first_name=first, last_name=last, role=User.Role.USER,
    )


@pytest.fixture
def lia(db):
    return _person('Lia', 'Prado', 'liap', 'segredo.lia@interpop.test')


@pytest.fixture
def beto(db):
    return _person('Beto', 'Nunes', 'beto.n', 'beto@interpop.test')


@pytest.fixture
def requests_by_editor(lia, beto, editor_user):
    return [
        BanRequest.objects.create(target=t, requested_by=editor_user, reason='Spam')
        for t in (lia, beto)
    ]


def _targets(api, **params):
    resp = api.get(REQUESTS_URL, params)
    assert resp.status_code == 200
    return {r['target']['username'] for r in resp.json()['results']}


@pytest.mark.parametrize('viewer', ['editor_user', 'admin_user', 'dev_user'])
@pytest.mark.parametrize('term', ['Lia', 'prado', 'liap', 'lia prado'])
def test_search_requests_by_name_and_username(
    viewer, term, request, authed_client_factory, requests_by_editor,
):
    api = authed_client_factory(request.getfixturevalue(viewer))
    assert _targets(api, search=term) == {'liap'}


@pytest.mark.parametrize('viewer', ['admin_user', 'dev_user'])
def test_admin_searches_requests_by_email(
    viewer, request, authed_client_factory, requests_by_editor, lia,
):
    api = authed_client_factory(request.getfixturevalue(viewer))
    assert _targets(api, search=lia.email) == {'liap'}


def test_editor_search_in_requests_ignores_email(
    authed_client_factory, requests_by_editor, editor_user, lia,
):
    """U11: a presença na lista revelaria o e-mail."""
    api = authed_client_factory(editor_user)
    for term in (lia.email, 'segredo', 'interpop.test'):
        assert _targets(api, search=term) == set(), term


def test_editor_search_stays_inside_own_requests(
    authed_client_factory, requests_by_editor, admin_user, editor_user,
):
    other = User.objects.create_user(
        username='outra.redatora', email='outra@interpop.test',
        password='SenhaForte!2026', role=User.Role.EDITOR,
    )
    assert _targets(authed_client_factory(other), search='Lia') == set()


def test_search_combines_with_status(
    authed_client_factory, requests_by_editor, admin_user, lia,
):
    BanRequest.objects.filter(target=lia).update(status=BanRequest.Status.REJECTED)
    api = authed_client_factory(admin_user)
    assert _targets(api, search='Lia', status='pending') == set()
    assert _targets(api, search='Lia', status='rejected') == {'liap'}


@pytest.mark.parametrize('url', [REQUESTS_URL, BANS_URL])
def test_pages_cover_every_row_once_even_with_equal_dates(
    url, authed_client_factory, admin_user, editor_user,
):
    people = User.objects.bulk_create([
        User(username=f'conta.{i:02d}', email=f'conta{i:02d}@interpop.test',
             role=User.Role.USER)
        for i in range(45)
    ])
    BanRequest.objects.bulk_create(
        [BanRequest(target=p, requested_by=editor_user, reason='Spam') for p in people],
    )
    Ban.objects.bulk_create(
        [Ban(user=p, banned_by=admin_user, reason='Spam') for p in people],
    )
    now = timezone.now()
    BanRequest.objects.update(created_at=now)
    Ban.objects.update(created_at=now)

    api = authed_client_factory(admin_user)
    seen = []
    for page in (1, 2, 3):
        body = api.get(url, {'page': page}).json()
        assert body['count'] == 45
        seen += [row['id'] for row in body['results']]
    assert seen == sorted(seen)
    assert len(set(seen)) == 45
