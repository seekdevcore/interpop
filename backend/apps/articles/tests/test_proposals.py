"""Proposta de alteração em matéria de outra pessoa (ADR-052, itens 15 a 20)."""
from __future__ import annotations

import pytest

from apps.articles.models import Article, ArticleVersion, Category

from .conftest import API


@pytest.fixture
def pending(article, propose):
    """Proposta em análise que muda o corpo."""
    assert propose(article, body='Corpo proposto.').status_code == 201
    return ArticleVersion.objects.get()


def approve(decide, proposal, **kw):
    return decide('article-versions', proposal.pk, 'approve', **kw)


def reject(decide, proposal, **kw):
    return decide('article-versions', proposal.pk, 'reject', **kw)


# ── Enviar ───────────────────────────────────────────────────────────────────

def test_sending_keeps_the_article_as_it_is(article, propose, colleague):
    before = Article.objects.values().get()
    resp = propose(article, title='Título proposto', excerpt='Resumo proposto.')

    assert resp.status_code == 201
    assert (resp.json()['status'], resp.json()['base_version']) == ('pending', 1)
    assert Article.objects.values().get() == before

    proposal = ArticleVersion.objects.get()
    assert proposal.author == colleague
    assert (proposal.title, proposal.excerpt) == ('Título proposto', 'Resumo proposto.')
    # O que não veio fica como está no ar: a linha guarda os cinco campos.
    assert (proposal.body, proposal.category, proposal.cover_caption) == (
        article.body, article.category, article.cover_caption)


def test_one_pending_proposal_per_article(article, pending, propose, dev_user, allow):
    resp = propose(article, title='Outra')
    assert resp.status_code == 409
    assert 'análise' in resp.json()['detail']
    assert ArticleVersion.objects.count() == 1


def test_another_can_be_sent_after_the_decision(article, pending, propose, decide):
    reject(decide, pending, reason='Não cabe.')
    assert propose(article).status_code == 201


@pytest.mark.parametrize('same', [
    lambda a: {'title': a.title},
    lambda a: {'title': a.title, 'body': f'{a.body}\r\n', 'category_id': a.category_id},
])
def test_proposal_without_changes_is_refused(same, article, propose):
    resp = propose(article, **same(article))
    assert resp.status_code == 400
    assert resp.json() == {'non_field_errors': ['A proposta está igual ao que está no ar.']}


def test_the_opened_version_is_required(article, client_for, colleague):
    resp = client_for(colleague).post(
        f'{API}/articles/{article.slug}/proposals/', {'title': 'Outro'}, format='json')
    assert resp.status_code == 400
    assert list(resp.json()) == ['version']


def test_proposal_from_an_old_screen_is_refused(article, propose):
    Article.objects.filter(pk=article.pk).update(version=2)
    assert propose(article, title='Outro', version=1).status_code == 409
    assert not ArticleVersion.objects.exists()


def test_drafts_take_no_proposal(make_article, editor_user, propose):
    resp = propose(make_article(editor_user, status='draft'))
    assert resp.status_code == 409
    assert 'no ar' in resp.json()['detail']


@pytest.mark.parametrize('data, field, message', [
    ({'title': ''}, 'title', 'O título é obrigatório.'),
    ({'title': 'a' * 121}, 'title', 'O título aceita até 120 caracteres.'),
    ({'excerpt': ''}, 'excerpt', 'O resumo é obrigatório.'),
    ({'category_id': None}, 'category_id', 'A categoria é obrigatória.'),
    ({'body': '\\textbf{a'}, 'body', 'Linha 1: falta fechar a chave de \\textbf{'),
])
def test_same_validation_as_publishing(data, field, message, article, propose):
    resp = propose(article, **data)
    assert resp.status_code == 400
    assert resp.json() == {field: [message]}


@pytest.mark.parametrize('body', [
    '\\image{fora-da-biblioteca.png}{Foto: X}', '\\artigo{nao-existe}{leia}',
])
def test_missing_photo_or_article_is_refused_when_sending(body, article, propose):
    resp = propose(article, body=body)
    assert resp.status_code == 400
    assert list(resp.json()) == ['body']
    assert not ArticleVersion.objects.exists()


@pytest.mark.parametrize('extra', ['cover_image', 'new_photos', 'removed_photos'])
def test_proposal_does_not_change_images(extra, article, propose):
    """Ignorar em silêncio faria a pessoa achar que a foto foi junto."""
    resp = propose(article, title='Outro', **{extra: ['x']})
    assert resp.status_code == 400
    assert not ArticleVersion.objects.exists()


# ── Aprovar ──────────────────────────────────────────────────────────────────

def test_approving_puts_the_text_on_air(article, pending, decide, admin_user):
    resp = approve(decide, pending)
    assert resp.status_code == 200
    assert resp.json()['status'] == 'approved'

    article.refresh_from_db()
    assert (article.body, article.version) == ('Corpo proposto.', 2)
    assert article.edited_at is not None
    pending.refresh_from_db()
    assert (pending.status, pending.decided_by) == ('approved', admin_user)
    assert pending.decided_at is not None
    # A própria proposta é a linha do histórico.
    assert ArticleVersion.objects.count() == 1


def test_category_alone_does_not_show_the_edited_notice(article, propose, decide):
    other = Category.objects.exclude(pk=article.category_id).first()
    propose(article, category_id=other.pk)
    assert approve(decide, ArticleVersion.objects.get()).status_code == 200
    article.refresh_from_db()
    assert (article.category, article.edited_at, article.version) == (other, None, 2)


def test_nobody_decides_their_own_proposal(article, pending, decide, colleague, allow):
    allow('editor', 'articles.review')
    for answer in (approve(decide, pending, by=colleague),
                   reject(decide, pending, by=colleague, reason='x')):
        assert answer.status_code == 403
        assert 'própria' in answer.json()['detail']
    pending.refresh_from_db()
    assert pending.status == 'pending'


def test_a_decided_proposal_is_not_decided_again(article, pending, decide, dev_user):
    approve(decide, pending)
    for answer in (approve(decide, pending, by=dev_user),
                   reject(decide, pending, by=dev_user, reason='x')):
        assert answer.status_code == 409
    article.refresh_from_db()
    assert article.version == 2


@pytest.mark.parametrize('change', ['title', 'cover_image', 'new_photos', 'status'])
def test_any_change_to_the_article_outdates_the_proposal(
    change, article, pending, decide, client_for, editor_user, tiny_image,
):
    data = {'title': 'Do autor', 'status': 'draft', 'cover_image': tiny_image,
            'new_photos': [tiny_image]}[change]
    client_for(editor_user).patch(
        f'{API}/articles/{article.slug}/', {change: data}, format='multipart')

    pending.refresh_from_db()
    assert (pending.status, pending.decided_by) == ('outdated', None)
    assert pending.decided_at is not None
    assert approve(decide, pending).status_code == 409
    article.refresh_from_db()
    assert article.body != 'Corpo proposto.'


def test_featuring_does_not_outdate_the_proposal(
    article, pending, client_for, admin_user,
):
    client_for(admin_user).patch(
        f'{API}/articles/{article.slug}/', {'is_featured': True}, format='json')
    pending.refresh_from_db()
    assert pending.status == 'pending'


def test_text_changed_outside_the_site_is_not_overwritten(article, pending, decide):
    """Mudança por fora (shell, SQL) não marca a proposta, mas o número não bate."""
    Article.objects.filter(pk=article.pk).update(body='Por fora.', version=2)
    assert approve(decide, pending).status_code == 409
    article.refresh_from_db()
    assert article.body == 'Por fora.'
    assert reject(decide, pending, reason='Refazer.').status_code == 200


def test_linked_article_that_left_the_air_bars_the_approval(
    article, propose, decide, make_article, admin_user,
):
    linked = make_article(admin_user, title='Citada')
    assert propose(article, body=f'\\artigo{{{linked.slug}}}{{leia}}').status_code == 201
    Article.objects.filter(pk=linked.pk).update(status='draft')

    proposal = ArticleVersion.objects.get()
    resp = approve(decide, proposal)

    assert resp.status_code == 400
    assert list(resp.json()) == ['body']
    article.refresh_from_db()
    proposal.refresh_from_db()
    assert (article.version, proposal.status) == (1, 'pending')


def test_deleted_category_bars_the_approval(article, propose, decide):
    other = Category.objects.create(name='Passageira')
    propose(article, category_id=other.pk)
    other.delete()
    resp = approve(decide, ArticleVersion.objects.get())
    assert resp.status_code == 400
    assert resp.json() == {'category_id': ['A categoria é obrigatória.']}


def test_approving_keeps_the_featured_mark(article, pending, decide):
    Article.objects.filter(pk=article.pk).update(is_featured=True)
    approve(decide, pending)
    article.refresh_from_db()
    assert article.is_featured


# ── Recusar ──────────────────────────────────────────────────────────────────

@pytest.mark.parametrize('data', [{}, {'reason': ''}, {'reason': '   '}, {'reason': 'a' * 301}])
def test_rejecting_needs_a_reason(data, pending, decide):
    resp = reject(decide, pending, **data)
    assert resp.status_code == 400
    assert list(resp.json()) == ['reason']
    pending.refresh_from_db()
    assert pending.status == 'pending'


def test_rejecting_keeps_the_article(article, pending, decide, admin_user):
    resp = reject(decide, pending, reason='O título atual é melhor.')
    assert resp.status_code == 200
    assert resp.json()['decision_note'] == 'O título atual é melhor.'
    article.refresh_from_db()
    pending.refresh_from_db()
    assert (article.version, article.edited_at) == (1, None)
    assert (pending.status, pending.decided_by) == ('rejected', admin_user)
