<!-- CHILD-EPIC BUCKET — seeded by the scaffolder; skips if it exists. en-CA folder: `qa/`.
     On OpenProject export → child Epic "Q&A" under the "Atividades de Apoio, Qualidade e Investigação" umbrella.
     Each QA-NN-*.md beside this README exports as a child of the "Q&A" Epic. -->

# Q&A — Quality Assurance (_Q&A_) — child-Epic bucket

> **What it is**: child-bucket of [`../`](../) (the Support/Quality/Investigation umbrella).
> **On OpenProject**: child Epic **"Q&A"** under the umbrella root Epic.
> **Global priority**: 🟡 Normal.

---

## Product vision (becomes the _description_ of the "Q&A" Epic on export)

Home of **cross-cutting quality work** — the activities that verify the product meets its quality bar but are **not bound to a single Feature**. **Quality here includes testing.** What belongs:

- **Test design / execution / automation** (e.g. the Gherkin `.feature` files + step-defs, the test pyramid, E2E suites).
- **Code review** campaigns and review checklists.
- **Quality gates** (coverage thresholds, lint/format gates, CI gates).
- **Hardening** passes (a11y audit, performance hardening, security review hand-off).

> **Q&A vs. feature-bound test work**: a test that covers **one** Feature/US is a `TNN.M.K` **inside that US** (parented to the Feature). Only **cross-cutting** quality work (global test strategy, a CI coverage gate, a project-wide a11y audit) lives here as `QA-NN`.

## Items in this bucket (each `QA-NN-*.md` → a child of the "Q&A" Epic)

| ID                                                 | Atividade de qualidade                                           | Categoria        | Status     |
| -------------------------------------------------- | ---------------------------------------------------------------- | ---------------- | ---------- |
| [`QA-01`](QA-01-adocao-politica-de-testes.md)      | Adoção da política de testes do projeto (`testing-standards.md`) | quality gate     | ✅ Done    |
| [`QA-02`](QA-02-estrategia-de-teste-da-busca.md)   | Estratégia de teste da busca editorial (TEST-STRATEGY)           | test design      | ✅ Done    |
| [`QA-03`](QA-03-revisoes-de-codigo-busca.md)       | Campanha de revisão de código da busca (3 fases)                 | code review      | ✅ Done    |
| [`QA-04`](QA-04-a11y-axe-core-busca.md)            | Auditoria de acessibilidade automatizada da busca (axe-core)     | hardening (a11y) | 🚧 Parcial |
| [`QA-05`](QA-05-gates-de-cobertura.md)             | Gates de cobertura e sweeps retroativos                          | quality gate     | ✅ Done    |
| [`QA-06`](QA-06-smoke-pos-deploy.md)               | Verificação de fumaça pós-deploy (`/healthz/`)                   | test execution   | ✅ Done    |
| [`QA-07`](QA-07-tipos-de-teste-avancados-busca.md) | Tipos de teste avançados (property/contract/mutation/visual)     | test design      | ⏳ Pending |

> **Q&A vs. teste US-bound**: testes que cobrem **uma** US (ex.: `T30.1.TY*` da busca) são `TNN.M.K` dentro daquela US — vivem no BACKLOG da feature, não aqui. Só o trabalho **transversal** (política global, gate de CI, estratégia, campanha de review) é `QA-NN`.

## Traceability

Uma `QA-NN` liga **↑** ao **RNF** (atributo de qualidade) e/ou **Feature/Epic** que verifica, e **↓** aos **artefatos** que produz (suites, gates de CI) e a qualquer **`BUG-NN`** que levante. Este `README.md` **não** é exportado como item.

## Related ADRs

- ADR-035..ADR-040 da busca (property/contract/mutation/visual/trigger/a11y) — propostos pela [QA-02](QA-02-estrategia-de-teste-da-busca.md) · ver [TEST-STRATEGY §8](../../../specs/busca-editorial/TEST-STRATEGY.md)
