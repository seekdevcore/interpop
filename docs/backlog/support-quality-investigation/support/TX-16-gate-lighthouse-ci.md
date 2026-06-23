# TX-16 — Gate automatizado de desempenho na esteira

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Tooling / Infra (CI)
> **Status**: ⏳ Pending
> **Sprint**: 5

---

## What & why

Tirar a verificação de Core Web Vitals do **"manual"** (blocker B-04 do [STATE](../../../specs/project/STATE.md)) e fazê-la rodar na esteira de CI: configurar **Lighthouse CI** (`lhci`) em `/buscar?q=kpop` bloqueando o PR quando os budgets regredirem. Gate proposto: `LCP ≤ 2.5s`, `INP ≤ 200ms`, `CLS ≤ 0.1`, `accessibility ≥ 95`, `performance ≥ 85`, e delta de bundle `≤ 20KB gz` vs `main`. A regressão de desempenho hoje passa silenciosa porque nenhum gate a barra — este `TX` fecha essa porta.

> Serve o projeto inteiro (qualquer rota pode ser auditada), não uma US específica → é `TX`, não `TNN.M.K`.

## Traceability

| Direction      | Links to                                                                                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ↑ motivated by | RNF de desempenho (NFR busca `p95 ≤ 300ms` + WCAG 2.2 AA) · [TEST-STRATEGY §9.7](../../../specs/busca-editorial/TEST-STRATEGY.md) (a11y score ≥95 no gate) · blocker [B-04](../../../specs/project/STATE.md) · [Improvement-system §U7/§11](../../../planning/Improvement-system.md) |
| ↓ delivered by | `<.github/workflows/lhci.yml + lighthouserc.json — PENDENTE>` · pré-requisito: [TX-18](TX-18-baseline-lighthouse-pre-busca.md) (baseline) + [TX-19](TX-19-gate-baseline-lighthouse-obrigatorio.md) (falha se baseline ausente)                                                       |

> Done = `lhci.yml` ativo, falhando o PR quando algum budget é violado; consome a baseline de TX-18.
