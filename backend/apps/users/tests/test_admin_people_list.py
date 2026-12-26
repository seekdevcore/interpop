"""
Listas do Painel no servidor (Fatia 10b, P9): resumo dos cartões, paginação
estável e a marca "Banimento solicitado" na linha do editor.
"""
from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from apps.moderation.models import BanRequest

User = get_user_model()

LIST_URL = '/api/v1/auth/users/'
SUMMARY_URL = '/api/v1/auth/users/summary/'


@pytest.fixture
def many_readers(db):
    """45 leitores com a mesma data de cadastro (empate na ordenação);
    os 3 primeiros estão banidos."""
    User.objects.bulk_create([
        User(
            username=f'conta.{i:02d}',
            email=f'conta{i:02d}@interpop.test',
            first_name='Conta',
            last_name=f'{i:02d}',
            role=User.Role.USER,
            is_banned=i < 3,
        )
        for i in range(45)
    ])
    User.objects.filter(username__startswith='conta.').update(
        date_joined=timezone.now(),
    )
    return list(User.objects.filter(username__startswith='conta.'))


def _request_ban(target, by, status=BanRequest.Status.PENDING):
    return BanRequest.objects.create(
        target=target, requested_by=by, reason='Spam', status=status,
    )


# ── Resumo dos cartões ───────────────────────────────────────────────────────

def test_summary_is_staff_only(api_client, authed_client_factory, reader_user):
    assert api_client.get(SUMMARY_URL).status_code == 401
    assert authed_client_factory(reader_user).get(SUMMARY_URL).status_code == 403


@pytest.mark.parametrize('staff', ['editor_user', 'admin_user'])
def test_banned_staff_cannot_read_summary(staff, request, authed_client_factory):
    user = request.getfixturevalue(staff)
    user.is_banned = True
    user.save(update_fields=['is_banned'])
    assert authed_client_factory(user).get(SUMMARY_URL).status_code == 403


@pytest.mark.parametrize('viewer', ['admin_user', 'dev_user'])
def test_summary_counts_the_whole_database(
    viewer, request, authed_client_factory, many_readers, admin_user, dev_user,
    editor_user,
):
    api = authed_client_factory(request.getfixturevalue(viewer))
    resp = api.get(SUMMARY_URL)
    assert resp.status_code == 200
    # 45 contas em massa + admin, dev e editor.
    assert resp.json() == {'total': 48, 'active': 45, 'staff': 2, 'banned': 3}


def test_editor_summary_has_no_banned_count(
    authed_client_factory, many_readers, editor_user, admin_user,
):
    body = authed_client_factory(editor_user).get(SUMMARY_URL).json()
    assert 'banned' not in body
    assert body == {'total': 47, 'active': 44, 'staff': 1}


def test_summary_ignores_list_filters(
    authed_client_factory, many_readers, admin_user,
):
    api = authed_client_factory(admin_user)
    filtered = api.get(SUMMARY_URL, {'search': 'conta.01', 'role': 'admin', 'page': 9})
    assert filtered.json() == api.get(SUMMARY_URL).json()


# ── Paginação e filtros ──────────────────────────────────────────────────────

def test_pages_cover_everyone_once_even_with_equal_dates(
    authed_client_factory, many_readers, admin_user,
):
    """Sem desempate, contas da mesma data podiam repetir ou sumir entre
    páginas."""
    api = authed_client_factory(admin_user)
    seen = []
    for page in (1, 2, 3):
        body = api.get(LIST_URL, {'page': page}).json()
        assert body['count'] == 46
        seen += [u['id'] for u in body['results']]
    assert len(seen) == len(set(seen)) == 46
    ties = [pk for pk in seen if pk != str(admin_user.pk)]
    assert ties == sorted(ties)


def test_page_that_does_not_exist_is_404(authed_client_factory, admin_user):
    assert authed_client_factory(admin_user).get(LIST_URL, {'page': 9}).status_code == 404


def test_page_search_and_filters_combine(
    authed_client_factory, many_readers, editor_user,
):
    api = authed_client_factory(editor_user)
    params = {'search': 'conta', 'role': 'user', 'is_banned': 'false'}
    first = api.get(LIST_URL, params).json()
    assert (first['count'], len(first['results'])) == (42, 20)
    last = api.get(LIST_URL, {**params, 'page': 3}).json()
    assert (last['count'], len(last['results'])) == (42, 2)


# ── "Banimento solicitado" ───────────────────────────────────────────────────

def _flags(api, **params):
    rows = api.get(LIST_URL, params).json()['results']
    return {u['username']: u['ban_requested'] for u in rows}


def test_ban_requested_marks_only_my_open_requests(
    authed_client_factory, editor_user, admin_user, many_readers,
):
    other_editor = User.objects.create_user(
        username='outra.redatora', email='outra@interpop.test',
        password='SenhaForte!2026', role=User.Role.EDITOR,
    )
    mine, theirs, decided, untouched = many_readers[3:7]
    _request_ban(mine, editor_user)
    _request_ban(theirs, other_editor)
    _request_ban(decided, editor_user, BanRequest.Status.REJECTED)

    flags = _flags(authed_client_factory(editor_user), search='conta')
    for user, expected in (
        (mine, True), (theirs, False), (decided, False), (untouched, False),
    ):
        got = flags.get(user.username)
        if got is None:
            got = authed_client_factory(editor_user).get(
                f'{LIST_URL}{user.pk}/',
            ).json()['ban_requested']
        assert got is expected, user.username


def test_ban_requested_survives_more_than_one_page_of_requests(
    authed_client_factory, editor_user, many_readers,
):
    """A lista de pedidos do editor também é paginada: a marca não pode
    depender da primeira página dela."""
    for user in many_readers:
        _request_ban(user, editor_user)
    api = authed_client_factory(editor_user)
    for page in (1, 2, 3):
        flags = _flags(api, search='conta', page=page)
        assert flags and all(flags.values()), page


def test_ban_requested_does_not_change_the_other_counts(
    authed_client_factory, editor_user, many_readers,
):
    """O Exists não pode multiplicar linhas nem mexer no count."""
    target = many_readers[10]
    for status in (BanRequest.Status.PENDING, BanRequest.Status.REJECTED):
        _request_ban(target, editor_user, status)
    body = authed_client_factory(editor_user).get(
        LIST_URL, {'search': target.username},
    ).json()
    assert body['count'] == 1
    assert body['results'][0]['ban_requested'] is True
