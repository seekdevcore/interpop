"""
Quem pode ler a lista e o detalhe de usuários, e o que cada cargo recebe (U11).

Bug: as duas views usavam IsPublisherOrReadOnly, que libera todo GET. Qualquer
visitante, sem login, lia e-mail, último acesso e situação de banimento de
todas as contas (LGPD).

Regra (decidida em 08/12/2026): só editor, admin e dev leem. O editor só
precisa reconhecer a pessoa para pedir o banimento, então não recebe e-mail
nem datas de acesso, e não consegue descobri-los por busca ou ordenação.
"""
from __future__ import annotations

import pytest

LIST_URL = '/api/v1/auth/users/'
PRIVATE_FIELDS = {'email', 'last_login', 'updated_at'}


def _detail_url(user):
    return f'{LIST_URL}{user.pk}/'


def _ids(resp):
    return {u['id'] for u in resp.json()['results']}


# ── Quem entra ───────────────────────────────────────────────────────────────

def test_anonymous_cannot_read_users(api_client, reader_user):
    for url in (LIST_URL, _detail_url(reader_user)):
        resp = api_client.get(url)
        assert resp.status_code == 401, url
        assert reader_user.email not in resp.content.decode()


def test_reader_cannot_read_users(authed_client_factory, reader_user, admin_user):
    api = authed_client_factory(reader_user)
    # Nem o próprio registro: para isso existe /auth/me/.
    for url in (LIST_URL, _detail_url(admin_user), _detail_url(reader_user)):
        assert api.get(url).status_code == 403, url


@pytest.mark.parametrize('staff', ['editor_user', 'admin_user', 'dev_user'])
def test_staff_can_read_users(staff, request, authed_client_factory, reader_user):
    api = authed_client_factory(request.getfixturevalue(staff))
    resp = api.get(LIST_URL)
    assert resp.status_code == 200
    assert str(reader_user.pk) in _ids(resp)
    assert api.get(_detail_url(reader_user)).status_code == 200


@pytest.mark.parametrize('staff', ['editor_user', 'admin_user'])
def test_banned_staff_cannot_read_users(
    staff, request, authed_client_factory, reader_user,
):
    user = request.getfixturevalue(staff)
    user.is_banned = True
    user.save(update_fields=['is_banned'])
    api = authed_client_factory(user)
    for url in (LIST_URL, _detail_url(reader_user)):
        assert api.get(url).status_code == 403, url


# ── O que cada cargo recebe ──────────────────────────────────────────────────

def test_editor_does_not_receive_private_fields(
    authed_client_factory, editor_user, reader_user,
):
    api = authed_client_factory(editor_user)
    rows = api.get(LIST_URL).json()['results']
    rows.append(api.get(_detail_url(reader_user)).json())
    for row in rows:
        assert not PRIVATE_FIELDS & row.keys()
        assert {'id', 'username', 'full_name', 'role', 'is_banned',
                'article_count', 'comment_count'} <= row.keys()


@pytest.mark.parametrize('staff', ['admin_user', 'dev_user'])
def test_admin_and_dev_receive_email(
    staff, request, authed_client_factory, reader_user,
):
    api = authed_client_factory(request.getfixturevalue(staff))
    detail = api.get(_detail_url(reader_user)).json()
    assert detail['email'] == reader_user.email
    assert PRIVATE_FIELDS <= detail.keys()
    rows = api.get(LIST_URL).json()['results']
    assert reader_user.email in {row['email'] for row in rows}


# ── Sem descobrir o e-mail por fora ──────────────────────────────────────────

def test_editor_search_ignores_email(authed_client_factory, editor_user, reader_user):
    """Senão, buscar "a@", "b@"... revelaria o e-mail pela presença na lista."""
    api = authed_client_factory(editor_user)
    assert _ids(api.get(LIST_URL, {'search': reader_user.email})) == set()
    by_username = api.get(LIST_URL, {'search': reader_user.username})
    assert _ids(by_username) == {str(reader_user.pk)}
    by_name = api.get(LIST_URL, {'search': reader_user.first_name})
    assert _ids(by_name) == {str(reader_user.pk)}


def test_admin_search_finds_by_email(authed_client_factory, admin_user, reader_user):
    api = authed_client_factory(admin_user)
    resp = api.get(LIST_URL, {'search': reader_user.email})
    assert _ids(resp) == {str(reader_user.pk)}


@pytest.mark.parametrize('field', sorted(PRIVATE_FIELDS))
def test_editor_cannot_order_by_private_field(
    field, authed_client_factory, editor_user, reader_user, admin_user,
):
    api = authed_client_factory(editor_user)

    def order(**params):
        return [u['id'] for u in api.get(LIST_URL, params).json()['results']]

    default = order()
    assert order(ordering=field) == default
    assert order(ordering=f'-{field}') == default
