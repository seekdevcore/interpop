# TX-observabilidade — Observabilidade mínima de go-live

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Backend / Infra
> **Status**: 🚧 In progress
> **Sprint**: 1–3

---

## What & why

Materializar os itens de observabilidade que o ADR-013 declara **gating do go-live**: SDK do **Sentry** (captura de erro + alertas para padrões de ataque: spike de 401, path traversal), **logging JSON estruturado** (substitui strings opacas do journald) e o endpoint **`/healthz/`** (base do smoke pós-deploy). Métricas Prometheus (queue depth do Celery) ficam para depois. A motivação dura: a auditoria achou 8+ `try/except: pass` que mascaram bugs silenciosamente — sem Sentry, esses bugs só aparecem quando o usuário some.

> Telemetria do app inteiro → `TX`. O `/healthz/` é também a base do smoke ([QA-06](../qa/QA-06-smoke-pos-deploy.md)).

## Traceability

| Direction      | Links to                                                                                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ motivated by | [ADR-013 observability gate](../../../planning/adrs/ADR-013-observability-gate.md) · [Improvement-system §observabilidade / Sprint 1 item 4](../../../planning/Improvement-system.md) |
| ↓ delivered by | `/healthz/` endpoint (apps/audit) · `<conta Sentry + DSN — Pendente, Sprint 1 item 4>` · `<LOGGING JSON — em config>`                                                                 |

> Done = Sentry recebendo erro de teste + logging JSON ativo + `/healthz/` respondendo. Prometheus fica deferido pós-Celery.
