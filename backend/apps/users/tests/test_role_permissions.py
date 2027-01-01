"""
Permissões editáveis no site (fatia 10d, ADR-054).

O que cada cargo pode com os valores iniciais está em `test_role_access.py`.
Aqui: as travas, a API que lê e muda a tabela, a auditoria e o efeito de cada
permissão ligada e desligada no endpoint dela.
"""
from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.core import mail
from django.core.cache import cache
from django.db import IntegrityError, connection, transaction
from django.test.utils import CaptureQueriesContext

from apps.articles.models import Article, Category
from apps.audit.models import AuditLog
from apps.comments.models import Comment
from apps.moderation.models import BanRequest
from apps.users import permission_catalog as catalog
from apps.users.access import user_can
from apps.users.models import RolePermission

User = get_user_model()

API = '/api/v1'
URL = f'{API}/auth/permissions/'
ROLES = ['dev', 'admin', 'editor', 'user']

# Escrito à mão, de propósito: se a lista do código mudar, este teste acusa.
# Colunas: dev, admin, editor, leitor. Maiúscula = célula que ninguém muda.
INITIAL = {
    'comments.create':        'S s s s',
    'comments.delete_own':    'S S S S',
    'comments.delete_others': 'S s n N',
    'users.view':             'S s s N',
    'users.view_email':       'S s n N',
    'bans.request':           'S s s N',
    'bans.review':            'S s n N',
    'bans.apply':             'S s n N',
    'bans.apply_admin':       'S N N N',
    'articles.create':        'S s s N',
    'articles.manage_own':    'S s s N',
    'articles.edit_others':   'S s n N',
    'articles.delete_others': 'S s n N',
    'articles.review':        'S s n N',
    'panel.access':           'S s s N',
    'metrics.view':           'S s n N',
    'permissions.manage':     'S s N N',
}
CELLS = [
    (code, role, mark)
    for code, row in INITIAL.items()
    for role, mark in zip(ROLES, row.split(), strict=True)
]


@pytest.fixture(autouse=True)
def _clear_throttle_cache():
    cache.clear()
    yield
    cache.clear()


def _account(name, role):
    return User.objects.create_user(
        username=name, email=f'{name}@interpop.test', password=None,
        first_name=name, last_name='Teste', role=role,
    )


@pytest.fixture
def people(db):
    return {role: _account(f'pessoa.{role}', role) for role in ROLES}


@pytest.fixture
def others(db):
    return {role: _account(f'outra.{role}', role) for role in ROLES}


@pytest.fixture
def as_role(api_client, people):
    def _as(role):
        api_client.force_authenticate(user=people.get(role))
        return api_client
    return _as


@pytest.fixture
def change(as_role):
    """Muda uma permissão pela API."""
    def _change(role, permission, allowed, *, actor='dev'):
        return as_role(actor).patch(
            URL, {'role': role, 'permission': permission, 'allowed': allowed},
            format='json',
        )
    return _change


@pytest.fixture
def make_article(db):
    category, _ = Category.objects.get_or_create(
        slug='test-permissoes', defaults={'name': 'Test Permissões'},
    )

    def _make(author, status='published'):
        n = Article.objects.count()
        return Article.objects.create(
            title=f'Matéria {n}', slug=f'materia-{n}', excerpt='x', body='x',
            cover_image='covers/teste.png', cover_caption='Foto: Teste',
            category=category, author=author, status=status,
        )
    return _make


# ── A lista e a função única ──────────────────────────────────────────────────

def test_catalog_has_exactly_the_approved_permissions():
    assert list(catalog.PERMISSIONS) == list(INITIAL)


@pytest.mark.django_db
@pytest.mark.parametrize('code, role, mark', CELLS)
def test_initial_values(code, role, mark):
    assert user_can(User(role=role), code) is (mark.lower() == 's')


@pytest.mark.django_db
def test_unknown_permission_is_denied_even_to_dev():
    assert user_can(User(role='dev'), 'nao.existe') is False


@pytest.mark.django_db
def test_nobody_and_unknown_role_are_denied():
    assert user_can(None, 'comments.create') is False
    assert user_can(AnonymousUser(), 'comments.create') is False
    assert user_can(User(role='inventado'), 'comments.create') is False


@pytest.mark.django_db
@pytest.mark.parametrize('role', ROLES)
def test_suspended_account_can_do_nothing(role):
    """Na função única, para nenhuma view precisar lembrar."""
    suspended = User(role=role, is_banned=True)
    assert [code for code in catalog.PERMISSIONS if user_can(suspended, code)] == []


@pytest.mark.django_db
def test_lock_beats_a_row_written_outside_the_api():
    """SQL direto, ou uma trava criada depois da linha."""
    RolePermission.objects.create(role='user', permission='metrics.view', allowed=True)
    RolePermission.objects.create(role='editor', permission='permissions.manage', allowed=True)
    RolePermission.objects.create(role='user', permission='comments.delete_own', allowed=False)

    assert user_can(User(role='user'), 'metrics.view') is False
    assert user_can(User(role='editor'), 'permissions.manage') is False
    assert user_can(User(role='user'), 'comments.delete_own') is True


@pytest.mark.django_db
def test_database_refuses_a_row_for_dev():
    with pytest.raises(IntegrityError), transaction.atomic():
        RolePermission.objects.create(role='dev', permission='metrics.view', allowed=False)


# ── Ler a tabela ──────────────────────────────────────────────────────────────

@pytest.mark.parametrize('role, expected', [
    (None, 401), ('user', 403), ('editor', 403), ('admin', 200), ('dev', 200),
])
def test_who_reads_the_table(as_role, role, expected):
    assert as_role(role).get(URL).status_code == expected


def _cells(response):
    return {
        (permission['key'], role): cell
        for group in response.data['groups']
        for permission in group['permissions']
        for role, cell in permission['roles'].items()
    }


@pytest.mark.parametrize('actor', ['admin', 'dev'])
def test_table_shows_values_and_locks_for_who_is_looking(as_role, actor):
    response = as_role(actor).get(URL)

    assert [r['key'] for r in response.data['roles']] == ROLES
    cells = _cells(response)
    assert len(cells) == len(CELLS)
    for code, role, mark in CELLS:
        cell = cells[code, role]
        locked = mark.isupper() or (role == 'admin' and actor == 'admin')
        assert cell['allowed'] is (mark.lower() == 's'), (code, role)
        assert bool(cell['lock_reason']) is locked, (code, role)


def test_table_shows_what_was_changed(change, as_role):
    change('editor', 'metrics.view', True)
    cells = _cells(as_role('admin').get(URL))
    assert cells['metrics.view', 'editor'] == {'allowed': True, 'lock_reason': None}


# ── Mudar: travas pela API ────────────────────────────────────────────────────

@pytest.mark.parametrize('actor, expected', [(None, 401), ('user', 403), ('editor', 403)])
def test_who_cannot_manage_changes_nothing(change, actor, expected):
    for code, role, mark in CELLS:
        response = change(role, code, mark.lower() != 's', actor=actor)
        assert response.status_code == expected, (code, role)
    assert not RolePermission.objects.exists()


@pytest.mark.parametrize('actor', ['admin', 'dev'])
def test_every_cell_obeys_its_lock(change, actor):
    for code, role, mark in CELLS:
        locked = mark.isupper() or (role == 'admin' and actor == 'admin')
        value = mark.lower() != 's'
        response = change(role, code, value, actor=actor)

        assert response.status_code == (403 if locked else 200), (code, role)
        saved = RolePermission.objects.filter(role=role, permission=code)
        if locked:
            assert response.data['detail'], (code, role)
            assert not saved.exists(), (code, role)
        else:
            assert response.data == {
                'role': role, 'permission': code, 'allowed': value, 'lock_reason': None,
            }
            # Volta ao que era: "gerenciar" e "Painel" desligados para o admin
            # derrubariam as células seguintes.
            assert change(role, code, not value, actor=actor).status_code == 200


# ── Mudar: o admin só concede o que tem ───────────────────────────────────────

def test_admin_cannot_grant_what_the_dev_took_from_admins(change, as_role, people):
    change('admin', 'metrics.view', False)

    response = change('editor', 'metrics.view', True, actor='admin')
    assert response.status_code == 403
    assert 'Seu cargo não tem' in str(response.data['detail'])
    assert user_can(people['editor'], 'metrics.view') is False
    assert not RolePermission.objects.filter(role='editor').exists()

    # A tela mostra o cadeado ao admin; ao dev, não.
    cell = _cells(as_role('admin').get(URL))['metrics.view', 'editor']
    assert cell == {'allowed': False, 'lock_reason': str(response.data['detail'])}
    cell = _cells(as_role('dev').get(URL))['metrics.view', 'editor']
    assert cell == {'allowed': False, 'lock_reason': None}
    assert change('editor', 'metrics.view', True).status_code == 200


def test_admin_can_take_away_what_admins_do_not_have(change, as_role):
    """Tirar não aumenta o poder de ninguém. Só não dá para devolver."""
    change('editor', 'metrics.view', True)
    change('admin', 'metrics.view', False)
    cell = _cells(as_role('admin').get(URL))['metrics.view', 'editor']
    assert cell == {'allowed': True, 'lock_reason': None}
    # Pedir o valor que já vale não concede nada.
    assert change('editor', 'metrics.view', True, actor='admin').status_code == 200

    response = change('editor', 'metrics.view', False, actor='admin')
    assert response.status_code == 200
    assert response.data['allowed'] is False
    assert response.data['lock_reason']
    assert change('editor', 'metrics.view', True, actor='admin').status_code == 403


def test_admin_cannot_give_readers_what_admins_lost(change):
    change('user', 'comments.create', False)
    change('admin', 'comments.create', False)
    assert change('user', 'comments.create', True, actor='admin').status_code == 403


def test_banned_admin_changes_nothing(change, people):
    User.objects.filter(pk=people['admin'].pk).update(is_banned=True)
    people['admin'].refresh_from_db()
    assert change('editor', 'metrics.view', True, actor='admin').status_code == 403


@pytest.mark.parametrize('body, field', [
    ({'role': 'editor', 'permission': 'nao.existe', 'allowed': True}, 'permission'),
    ({'role': 'chefe', 'permission': 'metrics.view', 'allowed': True}, 'role'),
    ({'role': 'editor', 'permission': 'metrics.view'}, 'allowed'),
    ({'role': 'editor', 'permission': 'metrics.view', 'allowed': None}, 'allowed'),
])
def test_invalid_request_names_the_field(as_role, body, field):
    response = as_role('dev').patch(URL, body, format='json')
    assert response.status_code == 400
    assert field in response.data
    assert not RolePermission.objects.exists()


# ── Auditoria ─────────────────────────────────────────────────────────────────

CHANGE = 'role_permission.change'


def test_change_is_audited_with_before_and_after(change, people):
    change('editor', 'metrics.view', True, actor='admin')
    change('editor', 'metrics.view', False, actor='dev')

    first, second = AuditLog.objects.filter(action=CHANGE).order_by('pk')
    assert first.actor == people['admin']
    assert first.metadata == {
        'role': 'editor', 'permission': 'metrics.view', 'before': False, 'after': True,
    }
    assert (first.request_method, first.request_path, first.response_status) == ('PATCH', URL, 200)
    assert second.actor == people['dev']
    assert (second.metadata['before'], second.metadata['after']) == (True, False)


def test_asking_for_the_current_value_records_nothing(change):
    assert change('editor', 'metrics.view', False).status_code == 200
    assert not RolePermission.objects.exists()
    assert not AuditLog.objects.filter(action=CHANGE).exists()


def test_refused_change_is_not_audited_as_a_change(change):
    change('user', 'metrics.view', True)
    assert not AuditLog.objects.filter(action=CHANGE).exists()


def test_change_is_undone_when_the_audit_fails(change, people, monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError('auditoria fora do ar')
    monkeypatch.setattr('apps.users.access.AuditLog.objects.create', boom)

    with pytest.raises(RuntimeError):
        change('editor', 'metrics.view', True)

    monkeypatch.undo()
    assert not RolePermission.objects.exists()
    assert user_can(people['editor'], 'metrics.view') is False


# ── Uma leitura por requisição ────────────────────────────────────────────────

@pytest.mark.parametrize('path', [
    '/auth/users/', '/auth/users/summary/', '/moderation/bans/',
    '/moderation/ban-requests/', '/articles/', '/auth/permissions/',
])
def test_table_is_read_once_per_request(as_role, path):
    client = as_role('admin')
    with CaptureQueriesContext(connection) as queries:
        assert client.get(f'{API}{path}').status_code == 200
    reads = [q for q in queries if 'role_permissions' in q['sql']]
    assert len(reads) == 1


# ── Cada permissão, ligada e desligada, no endpoint dela ──────────────────────

def _probe_comment(client, me, them, make_article):
    slug = make_article(them['admin']).slug
    return client.post(f'{API}/articles/{slug}/comments/', {'content': 'oi'}, format='json')


def _probe_like(client, me, them, make_article):
    comment = Comment.objects.create(
        article=make_article(them['admin']), author=them['admin'], content='oi')
    return client.post(f'{API}/comments/{comment.pk}/like/')


def _probe_delete_comment(client, me, them, make_article):
    comment = Comment.objects.create(
        article=make_article(them['admin']), author=them['user'], content='oi')
    return client.delete(f'{API}/comments/{comment.pk}/')


def _probe_request_ban(client, me, them, make_article):
    return client.post(
        f'{API}/moderation/ban-requests/',
        {'target_id': str(them['user'].pk), 'reason': 'spam'}, format='json')


def _probe_approve(client, me, them, make_article):
    ban_request = BanRequest.objects.create(
        target=them['user'], requested_by=them['editor'], reason='spam')
    return client.post(
        f'{API}/moderation/ban-requests/{ban_request.pk}/decide/',
        {'action': 'approve'}, format='json')


def _probe_ban(client, me, them, make_article):
    return client.post(
        f'{API}/moderation/bans/',
        {'user_id': str(them['user'].pk), 'reason': 'spam'}, format='json')


def _probe_create_article(client, me, them, make_article):
    make_article(them['admin'])
    return client.post(f'{API}/articles/', {}, format='json')


def _probe_edit_own(client, me, them, make_article):
    slug = make_article(me).slug
    return client.patch(f'{API}/articles/{slug}/', {'title': 'Novo'}, format='json')


def _probe_delete_own(client, me, them, make_article):
    return client.delete(f'{API}/articles/{make_article(me).slug}/')


def _probe_edit_other(client, me, them, make_article):
    slug = make_article(them['editor']).slug
    return client.patch(f'{API}/articles/{slug}/', {'title': 'Novo'}, format='json')


def _probe_delete_other(client, me, them, make_article):
    return client.delete(f'{API}/articles/{make_article(them["editor"]).slug}/')


def _probe_mark_featured(client, me, them, make_article):
    slug = make_article(them['editor']).slug
    return client.patch(f'{API}/articles/{slug}/', {'is_featured': True}, format='json')


def _get(path):
    return lambda client, me, them, make_article: client.get(f'{API}{path}')


EFFECTS = [
    ('comments.create', 'user', _probe_comment, 201),
    ('comments.create', 'user', _probe_like, 200),
    ('comments.create', 'editor', _probe_comment, 201),
    ('comments.delete_others', 'editor', _probe_delete_comment, 204),
    ('users.view', 'editor', _get('/auth/users/'), 200),
    ('users.view', 'editor', _get('/auth/users/summary/'), 200),
    ('bans.request', 'editor', _probe_request_ban, 201),
    ('bans.review', 'editor', _probe_approve, 200),
    ('bans.apply', 'editor', _probe_ban, 201),
    ('bans.apply', 'editor', _get('/moderation/bans/'), 200),
    # 400 = passou pela permissão e parou no formulário vazio.
    ('articles.create', 'editor', _probe_create_article, 400),
    ('articles.manage_own', 'editor', _probe_edit_own, 200),
    ('articles.manage_own', 'editor', _probe_delete_own, 204),
    ('articles.edit_others', 'editor', _probe_edit_other, 200),
    ('articles.delete_others', 'editor', _probe_delete_other, 204),
    ('articles.review', 'editor', _probe_mark_featured, 200),
    ('panel.access', 'editor', _get('/auth/users/'), 200),
    ('panel.access', 'editor', _probe_request_ban, 201),
    ('panel.access', 'admin', _get('/admin/metrics/'), 200),
    ('panel.access', 'admin', _get('/auth/permissions/'), 200),
    ('metrics.view', 'editor', _get('/admin/metrics/'), 200),
    ('permissions.manage', 'admin', _get('/auth/permissions/'), 200),
]


@pytest.mark.parametrize(
    'permission, role, probe, when_on', EFFECTS,
    ids=[f'{e[0]}-{e[1]}-{i}' for i, e in enumerate(EFFECTS)],
)
@pytest.mark.parametrize('allowed', [True, False])
def test_switch_takes_effect_on_the_next_request(
    change, as_role, people, others, make_article, permission, role, probe, when_on, allowed,
):
    assert change(role, permission, not allowed).status_code == 200
    assert change(role, permission, allowed).status_code == 200

    response = probe(as_role(role), people[role], others, make_article)
    assert response.status_code == (when_on if allowed else 403), response.data


def test_drafts_follow_create(change, as_role, others, make_article):
    make_article(others['admin'], status='draft')
    assert as_role('editor').get(f'{API}/articles/').data['count'] == 1
    change('editor', 'articles.create', False)
    assert as_role('editor').get(f'{API}/articles/').data['count'] == 0


def test_author_keeps_own_draft_without_create(change, as_role, people, others, make_article):
    """Quem pode editar as próprias precisa abri-las. As dos outros somem, e
    não se edita o que não se vê."""
    mine = make_article(people['editor'], status='draft').slug
    other = make_article(others['admin'], status='draft').slug
    change('editor', 'articles.create', False)
    change('editor', 'articles.edit_others', True)
    client = as_role('editor')

    listed = client.get(f'{API}/articles/').data['results']
    assert [a['slug'] for a in listed] == [mine]
    assert client.get(f'{API}/articles/{mine}/').status_code == 200
    assert client.get(f'{API}/articles/{other}/').status_code == 404
    edit = {'title': 'Novo'}
    assert client.patch(f'{API}/articles/{mine}/', edit, format='json').status_code == 200
    assert client.patch(f'{API}/articles/{other}/', edit, format='json').status_code == 404

    change('editor', 'articles.manage_own', False)
    assert as_role('editor').get(f'{API}/articles/{mine}/').status_code == 404


def test_edit_others_does_not_give_delete(change, as_role, others, make_article):
    change('editor', 'articles.edit_others', True)
    slug = make_article(others['editor']).slug
    assert as_role('editor').delete(f'{API}/articles/{slug}/').status_code == 403


def test_email_follows_its_own_permission(change, as_role, others):
    def search_and_row():
        client = as_role('editor')
        found = client.get(f'{API}/auth/users/', {'search': others['user'].email}).data['count']
        return found, 'email' in client.get(f'{API}/auth/users/').data['results'][0]

    assert search_and_row() == (0, False)
    change('editor', 'users.view_email', True)
    assert search_and_row() == (1, True)


def test_ban_search_by_email_needs_the_email_permission(change, as_role, others, people):
    """Presença no resultado revelaria o e-mail, como na lista de usuários."""
    as_role('dev').post(
        f'{API}/moderation/bans/',
        {'user_id': str(others['user'].pk), 'reason': 'spam'}, format='json')
    change('admin', 'users.view_email', False)

    search = {'search': others['user'].email}
    assert as_role('admin').get(f'{API}/moderation/bans/', search).data['count'] == 0
    assert as_role('dev').get(f'{API}/moderation/bans/', search).data['count'] == 1


def test_banned_count_follows_the_ban_permission(change, as_role):
    assert 'banned' not in as_role('editor').get(f'{API}/auth/users/summary/').data
    change('editor', 'bans.apply', True)
    assert 'banned' in as_role('editor').get(f'{API}/auth/users/summary/').data


# ── Banimento: o que continua fixo e o que a separação cria ───────────────────

def test_editor_with_ban_permission_still_obeys_the_hierarchy(change, as_role, people, others):
    change('editor', 'bans.apply', True)
    client = as_role('editor')

    def ban(target):
        return client.post(
            f'{API}/moderation/bans/', {'user_id': str(target.pk), 'reason': 'x'},
            format='json').status_code

    assert ban(others['editor']) == 201
    assert ban(others['admin']) == 400
    assert ban(others['dev']) == 400
    assert ban(people['editor']) == 400


def _decide(client, ban_request, action='approve'):
    return client.post(
        f'{API}/moderation/ban-requests/{ban_request.pk}/decide/',
        {'action': action}, format='json')


def test_own_request_needs_the_ban_permission_to_be_approved(change, as_role, people, others):
    change('editor', 'bans.review', True)
    mine = BanRequest.objects.create(
        target=others['user'], requested_by=people['editor'], reason='spam')

    response = _decide(as_role('editor'), mine)
    assert response.status_code == 403
    assert 'próprio pedido' in str(response.data['detail'])
    others['user'].refresh_from_db()
    mine.refresh_from_db()
    assert others['user'].is_banned is False
    assert mine.status == BanRequest.Status.PENDING

    change('editor', 'bans.apply', True)
    assert _decide(as_role('editor'), mine).status_code == 200


def test_own_request_can_be_rejected(change, as_role, people, others):
    """Recusar o próprio pedido é desistir dele."""
    change('editor', 'bans.review', True)
    mine = BanRequest.objects.create(
        target=others['user'], requested_by=people['editor'], reason='spam')
    assert _decide(as_role('editor'), mine, 'reject').status_code == 200


@pytest.mark.parametrize('action', ['approve', 'reject'])
def test_target_neither_sees_nor_decides_the_request(change, as_role, people, others, action):
    change('editor', 'bans.review', True)
    against_me = BanRequest.objects.create(
        target=people['editor'], requested_by=others['editor'], reason='spam')
    BanRequest.objects.create(
        target=others['user'], requested_by=others['editor'], reason='spam')

    client = as_role('editor')
    assert client.get(f'{API}/moderation/ban-requests/').data['count'] == 1
    assert _decide(client, against_me, action).status_code == 403
    against_me.refresh_from_db()
    assert against_me.status == BanRequest.Status.PENDING


def _notified(target, requester):
    mail.outbox.clear()
    BanRequest.objects.create(target=target, requested_by=requester, reason='spam')
    # Uma mensagem por pessoa: ninguém vê o endereço dos outros no "Para".
    assert all(len(m.to) == 1 for m in mail.outbox)
    return {m.to[0]: m.body for m in mail.outbox}


def test_request_email_goes_to_who_can_approve(change, people, others):
    change('admin', 'bans.review', False)
    change('editor', 'bans.review', True)
    User.objects.filter(pk=others['dev'].pk).update(is_banned=True)

    bodies = _notified(target=others['editor'], requester=people['editor'])

    # Sem os admins, sem a conta suspensa e sem o alvo do pedido.
    assert set(bodies) == {people['dev'].email, people['editor'].email}
    # O editor não vê e-mail de usuário no Painel; o aviso não o entrega.
    assert others['editor'].email in bodies[people['dev'].email]
    assert others['editor'].email not in bodies[people['editor'].email]
