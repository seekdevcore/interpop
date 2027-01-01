"""
O que cada cargo pode fazer, endpoint por endpoint (fatia 10d, ADR-054).

Escrito ANTES das permissões editáveis, sobre as checagens por cargo que
existiam em `da25c3f5`. É a prova de que ninguém ganha nem perde acesso no dia
da publicação: com os valores iniciais, estes testes têm de continuar verdes
sem mudar uma linha. Duas exceções, mudadas de propósito em 27/12 porque o
comportamento antigo era falha: o rascunho aberto pelo endereço e a conta
suspensa que ainda escrevia.

Cada matriz lê-se assim: visitante, leitor, editor, admin, dev.
"""
from __future__ import annotations

import io

import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.articles.models import Article, Category
from apps.comments.models import Comment
from apps.moderation.models import BanRequest
from apps.moderation.services import ban_user

User = get_user_model()

API = '/api/v1'
ACTORS = ['anon', 'reader', 'editor', 'admin', 'dev']


@pytest.fixture(autouse=True)
def _clear_throttle_cache():
    """O limite de comentários por minuto vaza entre testes sem isto."""
    cache.clear()
    yield
    cache.clear()


def _accounts(prefix):
    """Uma conta por cargo, sem senha: o hash dela deixaria a matriz lenta."""
    return {
        role: User.objects.create_user(
            username=f'{prefix}.{role}', email=f'{prefix}.{role}@interpop.test',
            password=None, first_name=prefix, last_name=role, role=value,
        )
        for role, value in (
            ('reader', User.Role.USER), ('editor', User.Role.EDITOR),
            ('admin', User.Role.ADMIN), ('dev', User.Role.DEV),
        )
    }


@pytest.fixture
def people(db):
    """Quem faz o pedido."""
    return _accounts('pessoa')


@pytest.fixture
def others(db):
    """Quem é alvo ou dono do conteúdo."""
    return _accounts('outra')


@pytest.fixture
def as_actor(api_client, people):
    def _as(actor):
        api_client.force_authenticate(user=people.get(actor))
        return api_client
    return _as


@pytest.fixture
def make_article(db):
    category, _ = Category.objects.get_or_create(
        slug='test-acesso', defaults={'name': 'Test Acesso'},
    )

    def _make(author, status=Article.Status.PUBLISHED, slug='materia'):
        return Article.objects.create(
            author=author, category=category, title='Matéria', slug=slug,
            excerpt='Resumo.', body='Corpo da matéria.', status=status,
            cover_image='covers/teste.png', cover_caption='Foto: Teste',
        )
    return _make


def _png():
    buf = io.BytesIO()
    Image.new('RGB', (16, 9)).save(buf, format='PNG')
    return SimpleUploadedFile('capa.png', buf.getvalue(), content_type='image/png')


def by_role(*expected):
    """Uma linha da matriz: o resultado esperado para cada um dos ACTORS."""
    assert len(expected) == len(ACTORS)
    return pytest.mark.parametrize(
        'actor, expected', list(zip(ACTORS, expected)), ids=ACTORS,
    )


# ── Publicações ──────────────────────────────────────────────────────────────

@by_role(False, False, True, True, True)
def test_list_shows_drafts(actor, expected, as_actor, make_article, others):
    make_article(others['editor'])
    make_article(others['editor'], status='draft', slug='rascunho')
    resp = as_actor(actor).get(f'{API}/articles/')
    assert resp.status_code == 200
    slugs = {a['slug'] for a in resp.json()['results']}
    assert ('rascunho' in slugs) is expected
    assert 'materia' in slugs


@by_role(401, 403, 201, 201, 201)
def test_create_article(actor, expected, as_actor, make_article):
    resp = as_actor(actor).post(f'{API}/articles/', {
        'title': 'Nova', 'excerpt': 'Resumo.', 'body': 'Corpo.',
        'status': 'draft', 'cover_caption': 'Foto: Teste', 'cover_image': _png(),
    }, format='multipart')
    assert resp.status_code == expected


@by_role(404, 404, 200, 200, 200)
def test_read_draft_by_address(actor, expected, as_actor, make_article, others):
    """A mesma regra da lista. Até 27/12 qualquer um lia, até sem login. É 404,
    e não 403, para não confirmar que a matéria existe."""
    make_article(others['editor'], status='draft')
    assert as_actor(actor).get(f'{API}/articles/materia/').status_code == expected


def test_former_editor_loses_own_draft(as_actor, make_article, people):
    """Autor rebaixado a leitor."""
    make_article(people['reader'], status='draft')
    assert as_actor('reader').get(f'{API}/articles/materia/').status_code == 404


@by_role(200, 200, 200, 200, 200)
def test_read_published_article(actor, expected, as_actor, make_article, others):
    make_article(others['editor'])
    assert as_actor(actor).get(f'{API}/articles/materia/').status_code == expected


@pytest.mark.parametrize('actor, expected', [
    # O leitor é autor quando era editor e foi rebaixado.
    ('reader', (403, 403)), ('editor', (200, 204)),
    ('admin', (200, 204)), ('dev', (200, 204)),
])
def test_edit_and_delete_own_article(actor, expected, as_actor, make_article, people):
    make_article(people[actor])
    api = as_actor(actor)
    edit = api.patch(f'{API}/articles/materia/', {'title': 'X'}, format='json')
    delete = api.delete(f'{API}/articles/materia/')
    assert (edit.status_code, delete.status_code) == expected


@by_role((401, 401), (403, 403), (403, 403), (200, 204), (200, 204))
def test_edit_and_delete_other_article(actor, expected, as_actor, make_article, others):
    make_article(others['editor'])
    api = as_actor(actor)
    edit = api.patch(f'{API}/articles/materia/', {'title': 'X'}, format='json')
    delete = api.delete(f'{API}/articles/materia/')
    assert (edit.status_code, delete.status_code) == expected


# ── Comentários ──────────────────────────────────────────────────────────────

@by_role(401, 201, 201, 201, 201)
def test_create_comment(actor, expected, as_actor, make_article, others):
    make_article(others['editor'])
    resp = as_actor(actor).post(
        f'{API}/articles/materia/comments/', {'content': 'Oi'}, format='json',
    )
    assert resp.status_code == expected


@by_role(401, 200, 200, 200, 200)
def test_like_comment(actor, expected, as_actor, make_article, others):
    comment = Comment.objects.create(
        article=make_article(others['editor']), author=others['reader'], content='Oi',
    )
    resp = as_actor(actor).post(f'{API}/comments/{comment.pk}/like/')
    assert resp.status_code == expected


@pytest.mark.parametrize('actor', ['reader', 'editor', 'admin', 'dev'])
def test_delete_own_comment(actor, as_actor, make_article, others, people):
    comment = Comment.objects.create(
        article=make_article(others['editor']), author=people[actor], content='Oi',
    )
    assert as_actor(actor).delete(f'{API}/comments/{comment.pk}/').status_code == 204


@by_role(401, 403, 403, 204, 204)
def test_delete_other_comment(actor, expected, as_actor, make_article, others, people):
    # A matéria é do editor: ser autor dela não dá poder sobre os comentários.
    comment = Comment.objects.create(
        article=make_article(people['editor']), author=others['reader'], content='Oi',
    )
    resp = as_actor(actor).delete(f'{API}/comments/{comment.pk}/')
    assert resp.status_code == expected


# ── Usuários ─────────────────────────────────────────────────────────────────

@by_role(401, 403, 200, 200, 200)
def test_read_users(actor, expected, as_actor, others):
    api = as_actor(actor)
    for path in ('users/', 'users/summary/', f'users/{others["reader"].pk}/'):
        assert api.get(f'{API}/auth/{path}').status_code == expected, path


@pytest.mark.parametrize('actor, sees_email', [
    ('editor', False), ('admin', True), ('dev', True),
])
def test_user_email(actor, sees_email, as_actor, others):
    api = as_actor(actor)
    target = others['reader']
    row = api.get(f'{API}/auth/users/{target.pk}/').json()
    private = {'email', 'last_login', 'updated_at'}
    assert (private & row.keys()) == (private if sees_email else set())
    found = api.get(f'{API}/auth/users/', {'search': target.email}).json()['results']
    assert bool(found) is sees_email


@pytest.mark.parametrize('actor, sees_banned', [
    ('editor', False), ('admin', True), ('dev', True),
])
def test_summary_counts_banned(actor, sees_banned, as_actor, others):
    body = as_actor(actor).get(f'{API}/auth/users/summary/').json()
    assert ('banned' in body) is sees_banned


# ── Banimentos ───────────────────────────────────────────────────────────────

@by_role(401, 403, 403, 200, 200)
def test_read_bans(actor, expected, as_actor, others, people):
    ban = ban_user(others['reader'], people['dev'], 'Spam')
    api = as_actor(actor)
    for path in ('bans/', f'bans/{ban.pk}/'):
        assert api.get(f'{API}/moderation/{path}').status_code == expected, path


@pytest.mark.parametrize('target', ['reader', 'editor'])
@by_role(401, 403, 403, 201, 201)
def test_ban_reader_or_editor(actor, expected, target, as_actor, others):
    resp = as_actor(actor).post(f'{API}/moderation/bans/', {
        'user_id': str(others[target].pk), 'reason': 'Spam',
    }, format='json')
    assert resp.status_code == expected
    others[target].refresh_from_db()
    assert others[target].is_banned is (expected == 201)


@by_role(401, 403, 403, 400, 201)
def test_ban_admin(actor, expected, as_actor, others):
    resp = as_actor(actor).post(f'{API}/moderation/bans/', {
        'user_id': str(others['admin'].pk), 'reason': 'Abuso',
    }, format='json')
    assert resp.status_code == expected


@by_role(401, 403, 403, 400, 400)
def test_nobody_bans_a_dev(actor, expected, as_actor, others):
    resp = as_actor(actor).post(f'{API}/moderation/bans/', {
        'user_id': str(others['dev'].pk), 'reason': 'Abuso',
    }, format='json')
    assert resp.status_code == expected


@pytest.mark.parametrize('actor', ['admin', 'dev'])
def test_nobody_bans_themselves(actor, as_actor, people):
    resp = as_actor(actor).post(f'{API}/moderation/bans/', {
        'user_id': str(people[actor].pk), 'reason': 'Teste',
    }, format='json')
    assert resp.status_code == 400


@pytest.mark.parametrize('target', ['reader', 'editor'])
@by_role(401, 403, 403, 204, 204)
def test_unban_reader_or_editor(actor, expected, target, as_actor, others, people):
    ban = ban_user(others[target], people['dev'], 'Spam')
    resp = as_actor(actor).delete(f'{API}/moderation/bans/{ban.pk}/')
    assert resp.status_code == expected


@by_role(401, 403, 403, 403, 204)
def test_unban_admin(actor, expected, as_actor, others, people):
    ban = ban_user(others['admin'], people['dev'], 'Abuso')
    resp = as_actor(actor).delete(f'{API}/moderation/bans/{ban.pk}/')
    assert resp.status_code == expected


# ── Pedidos de banimento ─────────────────────────────────────────────────────

@by_role(401, 403, 201, 201, 201)
def test_request_ban(actor, expected, as_actor, others):
    resp = as_actor(actor).post(f'{API}/moderation/ban-requests/', {
        'target_id': str(others['reader'].pk), 'reason': 'Spam',
    }, format='json')
    assert resp.status_code == expected


@pytest.mark.parametrize('target', ['admin', 'dev'])
@by_role(401, 403, 400, 400, 400)
def test_request_ban_of_admin_or_dev(actor, expected, target, as_actor, others):
    resp = as_actor(actor).post(f'{API}/moderation/ban-requests/', {
        'target_id': str(others[target].pk), 'reason': 'Abuso',
    }, format='json')
    assert resp.status_code == expected


@pytest.mark.parametrize('actor, sees', [
    ('reader', {'mine'}), ('editor', {'mine'}),
    ('admin', {'mine', 'theirs'}), ('dev', {'mine', 'theirs'}),
])
def test_read_ban_requests(actor, sees, as_actor, others, people):
    """Quem decide vê todos; os demais, só os que pediram."""
    for reason, author, target in (
        ('mine', people[actor], others['reader']),
        ('theirs', others['editor'], others['reader']),
    ):
        BanRequest.objects.create(target=target, requested_by=author, reason=reason)
    resp = as_actor(actor).get(f'{API}/moderation/ban-requests/')
    assert resp.status_code == 200
    assert {r['reason'] for r in resp.json()['results']} == sees


def test_visitor_cannot_read_ban_requests(as_actor):
    assert as_actor('anon').get(f'{API}/moderation/ban-requests/').status_code == 401


@pytest.mark.parametrize('action', ['approve', 'reject'])
@by_role(401, 403, 403, 200, 200)
def test_decide_ban_request(actor, expected, action, as_actor, others):
    obj = BanRequest.objects.create(
        target=others['reader'], requested_by=others['editor'], reason='Spam',
    )
    resp = as_actor(actor).post(
        f'{API}/moderation/ban-requests/{obj.pk}/decide/', {'action': action},
        format='json',
    )
    assert resp.status_code == expected
    others['reader'].refresh_from_db()
    assert others['reader'].is_banned is (expected == 200 and action == 'approve')


@pytest.mark.parametrize('actor', ['admin', 'dev'])
def test_approve_own_ban_request(actor, as_actor, others, people):
    """Quem pode banir direto também aprova o próprio pedido."""
    obj = BanRequest.objects.create(
        target=others['reader'], requested_by=people[actor], reason='Spam',
    )
    resp = as_actor(actor).post(
        f'{API}/moderation/ban-requests/{obj.pk}/decide/', {'action': 'approve'},
        format='json',
    )
    assert resp.status_code == 200


def test_ban_request_email_goes_to_admin_and_dev(people, others, mailoutbox):
    BanRequest.objects.create(
        target=others['reader'], requested_by=people['editor'], reason='Spam',
    )
    recipients = {address for mail in mailoutbox for address in mail.to}
    assert recipients == {
        people['admin'].email, people['dev'].email,
        others['admin'].email, others['dev'].email,
    }


# ── Métricas ─────────────────────────────────────────────────────────────────

@by_role(401, 403, 403, 200, 200)
def test_metrics(actor, expected, as_actor, db):
    assert as_actor(actor).get(f'{API}/admin/metrics/').status_code == expected


# ── Conta banida ─────────────────────────────────────────────────────────────

def _suspend(people, role):
    ban_user(people[role], people['dev'], 'Abuso')
    people[role].refresh_from_db()


def test_banned_admin_is_cut_off(as_actor, people, others, make_article):
    """O banimento vence o cargo em tudo que o cargo libera, e diz o motivo."""
    article = make_article(others['editor'])
    comment = Comment.objects.create(article=article, author=others['reader'], content='Oi')
    _suspend(people, 'admin')
    api = as_actor('admin')

    refused = {
        path: api.get(f'{API}/{path}') for path in (
            'auth/users/', 'auth/users/summary/', 'auth/permissions/',
            'moderation/bans/', 'moderation/ban-requests/', 'admin/metrics/',
        )
    }
    refused |= {
        'comentar': api.post(
            f'{API}/articles/materia/comments/', {'content': 'Oi'}, format='json'),
        'apagar comentário': api.delete(f'{API}/comments/{comment.pk}/'),
        'criar matéria': api.post(f'{API}/articles/', {}, format='json'),
        'editar matéria': api.patch(
            f'{API}/articles/materia/', {'title': 'X'}, format='json'),
        'excluir matéria': api.delete(f'{API}/articles/materia/'),
    }
    for what, resp in refused.items():
        assert resp.status_code == 403, what
        assert resp.json()['detail'] == 'Sua conta foi suspensa.', what

    article.refresh_from_db()
    comment.refresh_from_db()
    assert article.title == 'Matéria'
    assert comment.is_deleted is False


def test_banned_editor_keeps_only_the_public_site(as_actor, people, make_article):
    """Lê o que todo mundo lê. O próprio rascunho some, na lista e no endereço."""
    make_article(people['editor'])
    make_article(people['editor'], status='draft', slug='rascunho')
    _suspend(people, 'editor')
    api = as_actor('editor')

    assert api.get(f'{API}/articles/materia/').status_code == 200
    assert api.get(f'{API}/articles/rascunho/').status_code == 404
    listed = api.get(f'{API}/articles/')
    assert [a['slug'] for a in listed.json()['results']] == ['materia']


def test_banned_reader_cannot_delete_own_comment(as_actor, people, others, make_article):
    comment = Comment.objects.create(
        article=make_article(others['editor']), author=people['reader'], content='Oi')
    _suspend(people, 'reader')
    assert as_actor('reader').delete(f'{API}/comments/{comment.pk}/').status_code == 403
