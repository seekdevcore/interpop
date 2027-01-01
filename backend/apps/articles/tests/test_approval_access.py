"""Quem chega a cada endereço das aprovações editoriais (ADR-052, itens 1 a 4).

Sempre pela API, e não pela tela: o que a tela esconde não protege nada.
"""
from __future__ import annotations

import uuid

import pytest

from apps.articles.models import ArticleVersion, FeatureRequest

from .conftest import API

ENDPOINTS = {
    'propose':         ('post',   'articles/{slug}/proposals/'),
    'history':         ('get',    'articles/{slug}/history/'),
    'version':         ('get',    'article-versions/{version}/'),
    'approve':         ('post',   'article-versions/{version}/approve/'),
    'reject':          ('post',   'article-versions/{version}/reject/'),
    'request':         ('post',   'articles/{slug}/feature-request/'),
    'cancel':          ('delete', 'articles/{slug}/feature-request/'),
    'approve_feature': ('post',   'feature-requests/{feature}/approve/'),
    'reject_feature':  ('post',   'feature-requests/{feature}/reject/'),
}
READ = {'history', 'version'}
DECIDE = {'approve', 'reject', 'approve_feature', 'reject_feature'}
ASK = {'request', 'cancel'}


@pytest.fixture
def where(article, propose, ask_feature):
    """Matéria no ar com uma proposta e um pedido de destaque em análise."""
    assert propose(article).status_code == 201
    assert ask_feature(article).status_code == 201
    return {
        'slug': article.slug,
        'version': ArticleVersion.objects.get().pk,
        'feature': FeatureRequest.objects.get().pk,
    }


def _call(client, name, where):
    method, path = ENDPOINTS[name]
    return getattr(client, method)(f'{API}/{path.format(**where)}', {}, format='json')


# ── De fora da equipe: nada ali existe ───────────────────────────────────────

@pytest.fixture
def outsider(request, client_for, reader_user, colleague):
    def _make(kind):
        if kind == 'visitor':
            return client_for()
        if kind == 'reader':
            return client_for(reader_user)
        colleague.is_banned = True
        colleague.save(update_fields=['is_banned'])
        return client_for(colleague)
    return _make


@pytest.mark.parametrize('kind', ['visitor', 'reader', 'suspended'])
@pytest.mark.parametrize('name', ENDPOINTS)
def test_outsiders_get_the_same_answer_as_for_an_address_that_does_not_exist(
    name, kind, where, outsider,
):
    client = outsider(kind)
    missing = {'slug': 'nao-existe', 'version': uuid.uuid4(), 'feature': uuid.uuid4()}

    real, fake = _call(client, name, where), _call(client, name, missing)

    assert (real.status_code, fake.status_code) == (404, 404)
    assert real.json() == fake.json()


@pytest.mark.parametrize('name', ENDPOINTS)
@pytest.mark.parametrize('method', ['options', 'put'])
def test_other_methods_do_not_give_the_address_away(name, method, where, client_for):
    _, path = ENDPOINTS[name]
    url = f'{API}/{path.format(**where)}'
    assert getattr(client_for(), method)(url).status_code == 404


@pytest.mark.parametrize('name', ENDPOINTS)
def test_team_gets_404_for_what_does_not_exist(name, client_for, admin_user):
    missing = {'slug': 'nao-existe', 'version': uuid.uuid4(), 'feature': uuid.uuid4()}
    assert _call(client_for(admin_user), name, missing).status_code == 404


# ── Da equipe: cada ação com a sua permissão ─────────────────────────────────

@pytest.mark.parametrize('name', ENDPOINTS)
@pytest.mark.parametrize('person, granted, allowed', [
    ('editor_user', [],                       READ | ASK),               # o autor
    ('editor_user', ['articles.review'],      READ | DECIDE),            # marca direto
    ('colleague',   [],                       READ | {'propose'}),
    ('colleague',   ['articles.review'],      READ | DECIDE | {'propose'}),
    ('colleague',   ['articles.edit_others'], READ),                     # edita direto
    ('admin_user',  [],                       READ | DECIDE),
    ('dev_user',    [],                       READ | DECIDE),
])
def test_each_role_with_and_without_the_permission(
    name, person, granted, allowed, where, request, client_for, allow,
):
    """403 é "não pode". Quem pode recebe outra coisa: aqui já há uma proposta e um
    pedido, então enviar de novo dá 409, e recusar sem motivo dá 400."""
    allow('editor', *granted)
    resp = _call(client_for(request.getfixturevalue(person)), name, where)
    if person == 'colleague' and name in ('approve', 'reject'):
        allowed = allowed - {'approve', 'reject'}  # a proposta é da própria pessoa
    assert (resp.status_code != 403) == (name in allowed), resp.content
    assert resp.status_code != 404


@pytest.mark.parametrize('name', DECIDE)
def test_admin_without_the_permission_does_not_decide(
    name, where, client_for, admin_user, allow,
):
    allow('admin', 'articles.review', allowed=False)
    assert _call(client_for(admin_user), name, where).status_code == 403


ARTICLE_CODES = (
    'articles.create', 'articles.manage_own', 'articles.edit_others',
    'articles.delete_others', 'articles.review',
)


@pytest.mark.parametrize('name', sorted(READ))
@pytest.mark.parametrize('code, own, expected', [
    ('articles.create',        False, 200),
    ('articles.edit_others',   False, 200),
    ('articles.review',        False, 200),
    ('articles.manage_own',    True,  200),
    ('articles.manage_own',    False, 403),
    ('articles.delete_others', False, 403),
])
def test_who_reads_the_history(
    name, code, own, expected, where, client_for, editor_user, django_user_model, allow,
):
    allow('editor', *ARTICLE_CODES, allowed=False)
    allow('editor', code)
    other = django_user_model.objects.create_user(
        username='terceiro', email='terceiro@interpop.test', password=None, role='editor',
    )
    resp = _call(client_for(editor_user if own else other), name, where)
    assert resp.status_code == expected


def test_a_draft_the_person_does_not_see_is_not_confirmed(
    make_article, editor_user, client_for, colleague, allow,
):
    """Editor que só tem "as próprias" não vê o rascunho do outro, nem por aqui."""
    draft = make_article(editor_user, status='draft')
    allow('editor', 'articles.create', allowed=False)
    url = f'{API}/articles/{draft.slug}/history/'
    assert client_for(colleague).get(url).status_code == 404
    assert client_for(editor_user).get(url).status_code == 200


def test_review_alone_sees_what_it_has_to_decide(
    make_article, editor_user, client_for, colleague, allow,
):
    draft = make_article(editor_user, status='draft')
    allow('editor', *ARTICLE_CODES, allowed=False)
    allow('editor', 'articles.review')
    client = client_for(colleague)
    assert client.get(f'{API}/articles/{draft.slug}/').status_code == 200
    assert client.get(f'{API}/article-summary/').status_code == 200


# ── Perdeu o cargo ou a conta entre abrir a tela e decidir ───────────────────

@pytest.mark.parametrize('change', [
    {'role': 'editor'}, {'role': 'user'}, {'is_banned': True}, {'is_active': False},
])
@pytest.mark.parametrize('kind, model', [
    ('article-versions', ArticleVersion), ('feature-requests', FeatureRequest),
])
def test_the_decision_rereads_who_decides(
    kind, model, change, where, decide, admin_user, django_user_model,
):
    """O cliente guarda a pessoa como estava ao entrar; o banco já mudou."""
    django_user_model.objects.filter(pk=admin_user.pk).update(**change)
    pending = model.objects.get()
    for verb in ('approve', 'reject'):
        resp = decide(kind, pending.pk, verb, reason='Motivo', by=admin_user)
        assert resp.status_code == 403
    pending.refresh_from_db()
    assert pending.status == 'pending'


# ── Conta apagada ────────────────────────────────────────────────────────────

def test_deleted_account_leaves_the_records_without_the_name(
    article, propose, ask_feature, decide, client_for, colleague, admin_user, dev_user,
):
    """Itens 35 e 36: nada some, e a proposta pendente ainda pode ser decidida."""
    propose(article)
    ask_feature(article)
    asked = FeatureRequest.objects.get()
    decide('feature-requests', asked.pk, 'reject')
    colleague.delete()
    admin_user.delete()

    proposal = ArticleVersion.objects.get()
    asked.refresh_from_db()
    assert (proposal.author, proposal.status) == (None, 'pending')
    assert (asked.decided_by, asked.status) == (None, 'rejected')

    history = client_for(dev_user).get(f'{API}/articles/{article.slug}/history/').json()
    assert history['versions'][0]['author'] is None
    assert decide('article-versions', proposal.pk, 'approve', by=dev_user).status_code == 200


def test_deleting_the_article_takes_its_records(article, propose, ask_feature):
    propose(article)
    ask_feature(article)
    article.delete()
    assert not ArticleVersion.objects.exists()
    assert not FeatureRequest.objects.exists()
