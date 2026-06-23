# QA-06 — Verificação de fumaça pós-deploy

> **Type**: Q&A (quality activity)
> **Category**: test execution (smoke)
> **Layer**: Cross
> **Status**: ✅ Done (base) · 🚧 In progress (expansão busca)
> **Sprint**: 1+ (vivo)

---

## Quality objective

Garantir sanity-check rápido após cada deploy/restart: o endpoint **`/healthz/`** confirma que o sistema subiu e responde no básico (rollback automático se falhar; monitor externo UptimeRobot). Expansão prevista pela estratégia da busca: 1 assertion no smoke pós-deploy hitando `GET /api/v1/search/articles/?q=test` → 200 ou 503 (feature flag) em <100ms. Smoke não testa lógica — apenas que o serviço está vivo.

## Traceability ↑ (what it verifies)

| Verifies                | ID             | Where                                                                                                                                        |
| ----------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Política de testes      | tipo 7 (smoke) | [`testing-standards.md`](../../../tests/testing-standards.md)                                                                                |
| Observabilidade go-live | `/healthz/`    | [TX-observabilidade](../support/TX-observabilidade-sentry-logs-healthz.md) · [ADR-013](../../../planning/adrs/ADR-013-observability-gate.md) |

## Activity & artifacts ↓ (what it produces)

| Artifact                | Reference                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| Smoke base              | `/healthz/` em `apps/audit` (ativo)                                                              |
| Smoke navegado da busca | `8e2ac8f` smoke /buscar via @playwright/test ([TX-17](../support/TX-17-smoke-e2e-playwright.md)) |
| Smoke endpoint busca    | `<test_smoke_search_endpoint_responds_within_100ms — Pendente, T30.1.TY4 no BACKLOG da busca>`   |

> Apoiado pelo `/healthz/` da [TX-observabilidade](../support/TX-observabilidade-sentry-logs-healthz.md) e pelo runner Playwright da [TX-17](../support/TX-17-smoke-e2e-playwright.md).
