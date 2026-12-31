"""Test F2-B-01 / REVIEW-PHASE-2 — SET LOCAL statement_timeout durabilidade.

Cenário (Postgres-only — `SHOW statement_timeout` não é portátil):

Em autocommit, cada comando é uma TX própria. `SET LOCAL statement_timeout
= '500ms'` valia só durante ele mesmo, e o main query, logo depois, rodava
sem o cap. Invariante #12 quebrada em runtime.

Fix (commit que entrega F2-B-01): `_query_postgres` é
`@transaction.atomic`. Todos os cursores aninhados (statement_timeout,
main query, ts_lexize, EXPLAIN) compartilham a mesma TX e `SET LOCAL`
vale do início ao fim.

Este teste valida o comportamento DA TX, não o método interno do
service: abre TX, faz SET LOCAL, abre cursor diferente dentro da MESMA
TX, e confirma que `SHOW statement_timeout` ainda devolve o valor que
foi setado. Sem o fix, o segundo cursor reportaria o default ('0' = sem
cap).
"""
from __future__ import annotations

import pytest
from django.apps import apps
from django.db import connection, transaction

pytestmark = [
    pytest.mark.requires_postgres,
    # `available_apps` faz a limpeza usar TRUNCATE ... CASCADE: a search_index
    # nasce de SQL próprio, o Django não a conhece e ela aponta para articles.
    pytest.mark.django_db(
        transaction=True, available_apps=[app.name for app in apps.get_app_configs()],
    ),
    pytest.mark.skipif(
        connection.vendor != 'postgresql',
        reason='Postgres-only: SHOW statement_timeout não é portátil',
    ),
]


def test_set_local_statement_timeout_persists_across_cursors_inside_tx():
    """Dentro de transaction.atomic, SET LOCAL aplica ao TX inteiro."""
    target_ms = 500

    with transaction.atomic():
        # cursor 1: SET LOCAL
        with connection.cursor() as cur1:
            cur1.execute(f"SET LOCAL statement_timeout = '{target_ms}ms';")
            cur1.execute('SHOW statement_timeout;')
            value_inside_setter = cur1.fetchone()[0]

        # cursor 2: reabre dentro da MESMA TX. Sem @transaction.atomic
        # envolvendo, cur2 estaria em nova TX implícita e SHOW retornaria '0'.
        with connection.cursor() as cur2:
            cur2.execute('SHOW statement_timeout;')
            value_after_first_cursor_closed = cur2.fetchone()[0]

    # Ambos os cursores devem ver o mesmo cap (500ms; Postgres aceita '500ms'
    # ou normaliza — comparamos por conteúdo).
    assert value_inside_setter == value_after_first_cursor_closed, (
        f'SET LOCAL devia persistir cross-cursor dentro do TX. '
        f'cur1 reportou {value_inside_setter!r}, '
        f'cur2 reportou {value_after_first_cursor_closed!r}.'
    )
    assert '500' in value_inside_setter, (
        f'statement_timeout devia conter 500ms. got: {value_inside_setter!r}'
    )


def test_set_local_statement_timeout_does_nothing_outside_tx():
    """O defeito original, sem ``@transaction.atomic``.

    Em autocommit cada comando é a sua própria transação: o SET LOCAL acaba
    junto com ele, e a consulta seguinte roda sem limite, mesmo no mesmo cursor.
    """
    with connection.cursor() as cur:
        cur.execute('SHOW statement_timeout;')
        default = cur.fetchone()[0]
        cur.execute("SET LOCAL statement_timeout = '500ms';")
        cur.execute('SHOW statement_timeout;')
        after_set_local = cur.fetchone()[0]

    assert default != '500ms'
    assert after_set_local == default
