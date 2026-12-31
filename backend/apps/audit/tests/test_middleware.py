"""
Testes do RequestIDMiddleware, RequestContextFilter e AuditLogMiddleware —
observabilidade (A27 do Improvement-system §11.2) e registro de escritas.
"""
from __future__ import annotations

import logging

import pytest

from apps.audit.logging import (
    RequestContextFilter,
    request_id_var,
    user_id_var,
)
from apps.audit.models import AuditLog

# Os testes que batem em /api/v1/articles/ via Django test client precisam
# de DB porque a view consulta Article. Marca módulo inteiro pra evitar
# repetir o decorator em cada função.
pytestmark = pytest.mark.django_db


# ── RequestIDMiddleware via HTTP ──────────────────────────────────────────────

def test_response_carries_x_request_id_header(client):
    """Toda response deve carregar X-Request-ID — cliente pode logar
    em paralelo e usar pra reportar bug com correlação 1:1."""
    resp = client.get('/api/v1/articles/')
    assert resp.has_header('X-Request-ID')
    assert len(resp['X-Request-ID']) >= 8


def test_request_id_honors_client_provided_header(client):
    """Se cliente já gerou um ID (ex.: Sentry breadcrumb), middleware honra
    — facilita correlation cross-service."""
    custom = 'frontend-abc123'
    resp = client.get('/api/v1/articles/', HTTP_X_REQUEST_ID=custom)
    assert resp['X-Request-ID'] == custom


def test_request_id_truncated_to_64_chars(client):
    """Header malicioso com 10MB de lixo não passa adiante — cap em 64."""
    huge = 'x' * 10_000
    resp = client.get('/api/v1/articles/', HTTP_X_REQUEST_ID=huge)
    assert len(resp['X-Request-ID']) == 64


def test_distinct_requests_get_distinct_ids(client):
    r1 = client.get('/api/v1/articles/')
    r2 = client.get('/api/v1/articles/')
    assert r1['X-Request-ID'] != r2['X-Request-ID']


# ── Contextvars + RequestContextFilter ────────────────────────────────────────

def test_filter_injects_default_when_no_context():
    """Fora de request (script standalone, Celery task sem wrapper) o
    filter ainda deve funcionar com default '-' em vez de levantar."""
    f = RequestContextFilter()
    record = logging.LogRecord(
        name='test', level=logging.INFO, pathname='', lineno=0,
        msg='hi', args=None, exc_info=None,
    )
    assert f.filter(record) is True
    assert record.request_id == '-'
    assert record.user_id == '-'


def test_filter_picks_up_contextvar_values():
    """Quando RequestIDMiddleware popula os contextvars, o filter lê."""
    token_rid = request_id_var.set('abc123')
    token_uid = user_id_var.set('u42')
    try:
        f = RequestContextFilter()
        record = logging.LogRecord(
            name='test', level=logging.INFO, pathname='', lineno=0,
            msg='hi', args=None, exc_info=None,
        )
        f.filter(record)
        assert record.request_id == 'abc123'
        assert record.user_id == 'u42'
    finally:
        request_id_var.reset(token_rid)
        user_id_var.reset(token_uid)


# ── AuditLogMiddleware ────────────────────────────────────────────────────────
#
# O middleware roda depois da view e lê `request.user`. Quem põe o usuário do
# cookie JWT ali é o DRF (o setter de Request.user repassa para o request do
# Django). Se uma versão nova mudar isso, o log perde o autor sem dar erro.

LOGIN_URL = '/api/v1/auth/login/'
ME_URL = '/api/v1/auth/me/'


def _login(client, password='SenhaForte!2026'):
    return client.post(
        LOGIN_URL,
        data={'email': 'leitor@interpop.test', 'password': password},
        content_type='application/json',
    )


def test_audit_registra_escrita_com_o_autor_do_cookie(reader_user, client):
    assert _login(client).status_code == 200
    AuditLog.objects.all().delete()

    resp = client.patch(
        ME_URL,
        data={'bio': 'Nova bio'},
        content_type='application/json',
        HTTP_USER_AGENT='navegador-de-teste',
        REMOTE_ADDR='203.0.113.7',
    )
    assert resp.status_code == 200, resp.content

    log = AuditLog.objects.get()
    assert log.actor == reader_user
    assert log.action == f'PATCH {ME_URL}'
    assert log.request_path == ME_URL
    assert log.request_method == 'PATCH'
    assert log.response_status == 200
    assert log.ip_address == '203.0.113.7'
    assert log.user_agent == 'navegador-de-teste'


def test_audit_registra_escrita_recusada_sem_autor(reader_user, client):
    assert _login(client, password='errada').status_code == 400

    log = AuditLog.objects.get()
    assert log.actor is None
    assert log.response_status == 400


def test_audit_ignora_leitura_e_refresh(client):
    client.get('/api/v1/articles/')
    client.post('/api/v1/auth/refresh/')
    assert not AuditLog.objects.exists()


def test_falha_do_audit_nao_derruba_a_resposta(reader_user, client, monkeypatch):
    def quebra(_request):
        raise RuntimeError('audit fora do ar')

    monkeypatch.setattr('apps.audit.middleware.get_client_ip', quebra)
    assert _login(client).status_code == 200
    assert not AuditLog.objects.exists()
