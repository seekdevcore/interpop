"""E-mail a quem decide e registro na auditoria (ADR-052, itens 31 e 32)."""
from __future__ import annotations

import json

import pytest

from apps.articles.models import Article, ArticleVersion, FeatureRequest
from apps.audit.models import AuditLog

from .conftest import API


@pytest.fixture
def sent(django_capture_on_commit_callbacks, mailoutbox):
    """Os e-mails de uma ação, disparados como no commit."""
    def _run(action):
        mailoutbox.clear()
        with django_capture_on_commit_callbacks(execute=True):
            assert action().status_code == 201
            assert mailoutbox == [], 'saiu antes de gravar'
        return list(mailoutbox)
    return _run


def actions():
    """As ações nomeadas; o middleware grava as suas à parte (`POST /api/…`)."""
    return list(
        AuditLog.objects.exclude(action__contains='/').order_by('id')
        .values_list('action', flat=True)
    )


# ── E-mail ───────────────────────────────────────────────────────────────────

def test_each_reviewer_gets_their_own_message(
    article, propose, sent, admin_user, dev_user, settings,
):
    settings.SITE_URL = 'https://site.test'
    mails = sent(lambda: propose(article, body='Texto que não vai no e-mail.'))

    assert sorted(m.to for m in mails) == [[admin_user.email], [dev_user.email]]
    text = mails[0].subject + mails[0].body
    assert 'No ar' in text
    assert 'Colega Teste' in text
    assert 'https://site.test/admin/publicacoes' in text
    assert 'Texto que não vai' not in text
    assert 'colega@interpop.test' not in text


def test_the_feature_request_notifies_too(article, ask_feature, sent, admin_user):
    (mail,) = sent(lambda: ask_feature(article))
    assert mail.to == [admin_user.email]
    assert 'destaque' in mail.subject


def test_who_sent_and_who_cannot_enter_are_left_out(
    article, propose, sent, colleague, editor_user, admin_user, dev_user, allow,
):
    """O autor tem a permissão e recebe; quem enviou, a conta suspensa e a
    desativada não."""
    allow('editor', 'articles.review')
    admin_user.is_banned = True
    admin_user.save()
    dev_user.is_active = False
    dev_user.save()
    (mail,) = sent(lambda: propose(article))
    assert mail.to == [editor_user.email]


def test_line_break_in_the_title_does_not_stop_the_notice(
    make_article, editor_user, ask_feature, sent, admin_user,
):
    """Assunto de e-mail com quebra de linha é recusado pelo Django."""
    article = make_article(editor_user, slug='quebra')
    Article.objects.filter(pk=article.pk).update(title='Duas\nlinhas')
    (mail,) = sent(lambda: ask_feature(article))
    assert 'Duas linhas' in mail.subject


@pytest.mark.parametrize('send, model', [
    ('propose', ArticleVersion), ('ask_feature', FeatureRequest),
])
def test_a_failed_notice_does_not_undo_what_was_sent(
    send, model, article, django_capture_on_commit_callbacks, monkeypatch, admin_user,
    request,
):
    from apps.articles import tasks

    send = request.getfixturevalue(send)

    def broken(*args, **kwargs):
        raise OSError('sem servidor de e-mail')

    monkeypatch.setattr(tasks, 'send_mass_mail', broken)
    with django_capture_on_commit_callbacks(execute=True):
        assert send(article).status_code == 201
    assert model.objects.filter(status='pending').exists()


def test_nothing_is_sent_when_refused(
    article, propose, django_capture_on_commit_callbacks, mailoutbox, admin_user,
):
    with django_capture_on_commit_callbacks(execute=True) as callbacks:
        assert propose(article, title='').status_code == 400
    assert (callbacks, mailoutbox) == ([], [])


# ── Auditoria ────────────────────────────────────────────────────────────────

def test_every_action_is_recorded(
    article, propose, ask_feature, decide, client_for, admin_user, editor_user,
):
    url = f'{API}/articles/{article.slug}/'
    propose(article)
    decide('article-versions', ArticleVersion.objects.get().pk, 'approve')
    propose(article, title='Outra')
    decide('article-versions', ArticleVersion.objects.get(status='pending').pk, 'reject',
           reason='Não.')
    propose(article, title='Mais uma')
    client_for(editor_user).patch(url, {'title': 'Do autor'}, format='json')
    assert actions() == [
        'article_proposal.submit', 'article_proposal.approve',
        'article_proposal.submit', 'article_proposal.reject',
        'article_proposal.submit', 'article_proposal.outdate',
    ]

    AuditLog.objects.all().delete()
    ask_feature(article)
    client_for(editor_user).delete(f'{url}feature-request/')
    ask_feature(article)
    decide('feature-requests', FeatureRequest.objects.get(status='pending').pk, 'reject')
    ask_feature(article)
    decide('feature-requests', FeatureRequest.objects.get(status='pending').pk, 'approve')
    client_for(admin_user).patch(url, {'is_featured': False}, format='json')
    client_for(admin_user).patch(url, {'is_featured': True}, format='json')
    client_for(editor_user).patch(url, {'status': 'draft'}, format='json')
    assert actions() == [
        'feature_request.submit', 'feature_request.cancel',
        'feature_request.submit', 'feature_request.reject',
        'feature_request.submit', 'feature_request.approve',
        'article.unfeature', 'article.feature', 'article.unfeature',
    ]


def test_the_record_names_the_article_and_not_the_person(
    article, propose, colleague,
):
    propose(article, body='Texto proposto.')
    log = AuditLog.objects.get(action='article_proposal.submit')
    proposal = ArticleVersion.objects.get()
    assert log.actor == colleague
    assert log.target_repr == 'No ar'
    assert log.metadata == {
        'article': str(article.pk), 'version': 1, 'proposal': str(proposal.pk),
    }
    assert 'Colega' not in json.dumps(log.metadata) + log.target_repr


@pytest.mark.parametrize('action', ['submit', 'approve'])
def test_without_the_record_the_action_is_undone(
    action, article, propose, decide, monkeypatch,
):
    if action == 'approve':
        propose(article)
    create = AuditLog.objects.create

    def broken(**fields):
        if fields['action'] == f'article_proposal.{action}':
            raise RuntimeError('auditoria fora do ar')
        return create(**fields)

    monkeypatch.setattr(AuditLog.objects, 'create', broken)
    with pytest.raises(RuntimeError):
        if action == 'submit':
            propose(article)
        else:
            decide('article-versions', ArticleVersion.objects.get().pk, 'approve')

    article.refresh_from_db()
    assert (article.title, article.version) == ('No ar', 1)
    assert list(ArticleVersion.objects.values_list('status', flat=True)) == (
        [] if action == 'submit' else ['pending'])
