# ADR-013: Stack mínima de observabilidade ANTES de IP público

## Status

Accepted. Implementação parcial concluída em Sprint 1.

## Context

Auditoria identificou 8+ `try/except: pass` que mascaram bugs silenciosamente. Caso mais grave: `users/services.py:82-84` escondeu o bug C1 (rotação JWT quebrada por 1 mês). Sem observabilidade, bugs só viram visíveis quando usuário reclama — e na maior parte das vezes ele não reclama, só para de voltar.

## Decision

**Gating items do go-live**, junto com SSL e ALLOWED_HOSTS:

1. **Sentry SDK** com PII scrubbing
2. **LOGGING JSON estruturado** com request_id + user_id por linha
3. **`/healthz/` endpoint** retornando `{status, db, cache}` em <50ms

Métricas Prometheus ficam para depois do Celery (precisa de processo separado pra exportar queue depth).

## Consequences

**Positivas:**

- Bugs silenciosos viram visíveis em Sentry.
- Investigação pós-incidente tem request_id pra correlacionar logs.
- UptimeRobot externo bate /healthz/ a cada minuto.

**Trade-off:**

- Sentry free tier (5k events/mês) cobre tráfego pré-30k MAU — custo zero hoje.

## Cross-ref

- Implementação: `backend/apps/audit/sentry.py`, `backend/config/settings/base.py::LOGGING`, `backend/apps/audit/health_view.py` + 4 tests em `test_health.py`.
- Fonte: `Improvement-system.md §11.0 ADR-013`.
