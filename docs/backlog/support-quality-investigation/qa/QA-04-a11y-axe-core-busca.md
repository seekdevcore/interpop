# QA-04 — Auditoria de acessibilidade automatizada da busca

> **Type**: Q&A (quality activity)
> **Category**: hardening (a11y)
> **Layer**: Frontend
> **Status**: ✅ Done (unit) · ⏳ Pending (E2E + manual)
> **Sprint**: 4 (unit) → 5 (E2E/manual)

---

## Quality objective

Verificar conformidade **WCAG 2.2 AA** da página de busca por três camadas (a política §9.1 do TEST-STRATEGY: unit pega ~30%, E2E pega DOM real, manual pega UX de leitor de tela): **axe-core unit** (`@axe-core/react` + `jest-axe`) em cada estado do `<Buscar />` — empty/loading/results/no-results/error/rate-limited; **axe E2E** (`@axe-core/playwright`) em `/buscar?q=kpop` navegado real; e **manual** NVDA + VoiceOver gravado. WCAG 2.2 AA é regra dura do §4 do CLAUDE.md — a11y declarada sem E2E+manual é teórica.

## Traceability ↑ (what it verifies)

| Verifies        | ID           | Where                                                                             |
| --------------- | ------------ | --------------------------------------------------------------------------------- |
| RNF a11y        | WCAG 2.2 AA  | [TEST-STRATEGY §2 tipo 8 / §9.1](../../../specs/busca-editorial/TEST-STRATEGY.md) |
| Feature coberta | F-30 (EP-10) | [busca-editorial/](../../../specs/busca-editorial/)                               |

## Activity & artifacts ↓ (what it produces)

| Artifact         | Reference                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Testes a11y unit | `cbb9001` BLOQUEIO-2 a11y axe-core 12 testes + fix landmark Skeleton · `f0b3f34` integration Buscar + SearchResults + a11y axe-core |
| A11y E2E         | `<axe-playwright em /buscar — Pendente, sobre o smoke da [TX-17](../support/TX-17-smoke-e2e-playwright.md)>`                        |
| A11y manual      | `<gravações NVDA + VoiceOver em docs/tests/a11y-recordings/ — Pendente Sprint 5>`                                                   |

> Depende do runner Playwright de [TX-17](../support/TX-17-smoke-e2e-playwright.md) para a camada E2E. O gate Lighthouse a11y ≥95 vive em [TX-16](../support/TX-16-gate-lighthouse-ci.md).
