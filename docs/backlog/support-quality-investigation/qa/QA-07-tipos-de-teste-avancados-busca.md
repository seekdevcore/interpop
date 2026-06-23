# QA-07 — Tipos de teste avançados da busca (property, contract, mutation, visual)

> **Type**: Q&A (quality activity)
> **Category**: test design / hardening
> **Layer**: Cross
> **Status**: ⏳ Pending (parcial)
> **Sprint**: 4 (property/contract) → 5 (mutation/visual)

---

## Quality objective

Adotar, para o módulo crítico de busca, os **tipos de teste de extensão** que o TEST-STRATEGY identificou como lacunas graves do DESIGN (anti-sycophancy §9): **property-based** via Hypothesis (5 invariantes que são propriedades por definição: determinismo, simetria normalize, round-trip de cursor), **contract testing** via schemathesis (drift silencioso OpenAPI ↔ openapi-typescript), **mutation testing** via mutmut em `SearchService` (cobertura 85% pode ser tautológica) e **visual regression** via Playwright `toHaveScreenshot` (5 estados × 2 temas = superfícies frágeis). Cada um virou ADR de teste dedicado.

## Traceability ↑ (what it verifies)

| Verifies               | ID                      | Where                                                               |
| ---------------------- | ----------------------- | ------------------------------------------------------------------- |
| Invariantes de domínio | 12 invariantes da busca | [TEST-STRATEGY §4](../../../specs/busca-editorial/TEST-STRATEGY.md) |
| Catálogo de extensão   | §2.11 (13 tipos)        | [`testing-standards.md`](../../../tests/testing-standards.md)       |
| Feature coberta        | F-30 (EP-10)            | [busca-editorial/](../../../specs/busca-editorial/)                 |

## Activity & artifacts ↓ (what it produces)

| Artifact                | Reference                                                                                                                                                                                                                                                       |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ADRs de teste propostos | ADR-035 property-based · ADR-036 contract (schemathesis) · ADR-037 mutation (mutmut) · ADR-038 visual regression (Playwright) · ADR-039 protocolo trigger SQL · ADR-040 a11y E2E + manual ([TEST-STRATEGY §8](../../../specs/busca-editorial/TEST-STRATEGY.md)) |
| Tasks US-bound          | `T30.1.TY1/TY8` property · `T30.1.TY9` contract · `T30.1.TY12` mutation · `T30.1.TY13` visual · `T30.1.TY14` SAST (no BACKLOG da busca)                                                                                                                         |
| Quality gate            | mutation score ≥75% (nightly, warning); schemathesis bloqueia merge                                                                                                                                                                                             |

> Decorre da estratégia-mãe [QA-02](QA-02-estrategia-de-teste-da-busca.md). A camada a11y dessa estratégia vive em [QA-04](QA-04-a11y-axe-core-busca.md).
