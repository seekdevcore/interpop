<!-- CHILD-EPIC BUCKET — seeded by the scaffolder; skips if it exists. en-CA folder: `support/`.
     On OpenProject export → child Epic "Apoio" under the "Atividades de Apoio, Qualidade e Investigação" umbrella.
     Each TX-NN-*.md beside this README exports as a TASK child of the "Apoio" Epic. This is the migrated home of
     the former `atividades-complementares/` bucket (same TX-NN ids, same purpose). -->

# Support (_Apoio_) — child-Epic bucket

> **What it is**: child-bucket of [`../`](../) (the Support/Quality/Investigation umbrella).
> **On OpenProject**: child Epic **"Apoio"** under the umbrella root Epic.
> **Global priority**: 🟡 Normal.

---

## Product vision (becomes the _description_ of the "Apoio" Epic on export)

Home of all **technical, configuration and infrastructure work that is NOT tied directly to a Feature or User Story** and is therefore a **cross-cutting Task `TX-NN`** — **not a Feature** (`SKILL.md` Rule 6 / Rule 4 of [`05-convencoes-interpop.md`](../../../../../references/05-convencoes-interpop.md)). Examples: environment variables, lint/format (ESLint/Prettier), CI/CD, `docker-compose`, initial folder scaffolding, observability (Sentry/Prometheus), config files.

> **Why it exists**: technical configuration is not a client-facing deliverable → not a Feature. But it needs a **visible, traceable** home for the technical team — here, as `TX-01`, `TX-02`, …
>
> **What does NOT belong here**: a technical task that **supports one specific US** — that is a `TNN.M.K` **inside that US**, not a `TX`.

## Items in this bucket (each `TX-NN-*.md` beside this README → a Task child of the "Apoio" Epic)

| ID                                                                | Tarefa técnica                                                               | Camada           | Status         |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------- | -------------- |
| [`TX-16`](TX-16-gate-lighthouse-ci.md)                            | Gate automatizado de desempenho na esteira (Lighthouse CI em `/buscar`)      | Tooling/CI       | ⏳ Pending     |
| [`TX-17`](TX-17-smoke-e2e-playwright.md)                          | Smoke navegado da página de busca (`@playwright/test`)                       | Tooling/E2E      | ✅ Done        |
| [`TX-18`](TX-18-baseline-lighthouse-pre-busca.md)                 | Linha de base de desempenho antes da busca (4 JSONs)                         | Tooling/perf     | ✅ Done        |
| [`TX-19`](TX-19-gate-baseline-lighthouse-obrigatorio.md)          | Falha da esteira quando a linha de base some                                 | Tooling/CI       | ⏳ Pending     |
| [`TX-S15`](TX-S15-esteira-de-seguranca.md)                        | Esteira de segurança na CI (gitleaks, pip-audit, npm audit, bandit, semgrep) | Infra/Security   | ✅ Done        |
| [`TX-S16`](TX-S16-dependabot.md)                                  | Atualização automática de dependências (Dependabot)                          | Infra/Security   | ✅ Done        |
| [`TX-S17`](TX-S17-deps-sincronizacao-uv-requirements.md)          | Sincronização do lockfile uv ↔ requirements                                  | Infra/build      | ✅ Done        |
| [`TX-S3`](TX-S3-csp-report-only.md)                               | Política de segurança de conteúdo (CSP report-only → enforce)                | Backend/Security | 🚧 Parcial     |
| [`TX-tooling`](TX-tooling-frontend-lint-format-hooks.md)          | Lint, formatação e hooks de commit (Prettier/ESLint/Husky/commitlint)        | Tooling          | ✅ Done        |
| [`TX-ci`](TX-ci-esteira-cobertura.md)                             | Esteira de CI com gate de cobertura                                          | Infra/CI         | ✅ Done        |
| [`TX-observabilidade`](TX-observabilidade-sentry-logs-healthz.md) | Observabilidade mínima de go-live (Sentry + logs JSON + `/healthz/`)         | Backend/Infra    | 🚧 In progress |
| [`TX-docs`](TX-docs-reorganizacao-espinha.md)                     | Reorganização da documentação e espinha de rastreabilidade                   | Tooling/docs     | ✅ Done        |

> **IDs preservados**: `TX-16..TX-19` e `TX-18` vêm do Sprint 5 / TEST-STRATEGY; `S3/S15/S16/S17` vêm do Improvement-system (prefixados `TX-` para indicar que são Tasks de apoio, não US). Tarefas `TX` que servem **uma** US específica permanecem como `TNN.M.K` dentro daquela US (ex.: `T30.4.X1`), e **não** vivem aqui.

## Traceability

A `TX` serve o projeto, não uma Feature — então liga **↑** ao **ADR** ou **RNF** que a motiva (se houver) e **↓** ao **commit/PR** que a entrega. Este `README.md` **não** é exportado como item.

## Related ADRs

- [ADR-006 — DevSecOps embedded](../../../planning/adrs/ADR-006-devsecops-embedded.md) (motiva TX-S15/S16/S17/S3)
- [ADR-013 — Observability gate](../../../planning/adrs/ADR-013-observability-gate.md) (motiva TX-observabilidade)
