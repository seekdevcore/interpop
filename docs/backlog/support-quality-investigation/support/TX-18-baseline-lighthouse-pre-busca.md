# TX-18 — Linha de base de desempenho antes da busca

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Tooling (perf)
> **Status**: ✅ Done
> **Sprint**: 4

---

## What & why

Medir e versionar a **linha de base** de Lighthouse **antes** de a feature de busca entrar, para que o gate de TX-16 compare a regressão contra um número honesto (e não contra o vazio). Produziu 4 JSONs de baseline + README descritivo em `docs/performance/`. Sem essa medição prévia, qualquer afirmação de "não regrediu" seria sem lastro.

> Mede o projeto como um todo (estado pré-feature) → `TX`, não US-bound.

## Traceability

| Direction      | Links to                                                                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ motivated by | [TX-16](TX-16-gate-lighthouse-ci.md) (o gate precisa de baseline) · [TEST-STRATEGY §6.3/§9.9](../../../specs/busca-editorial/TEST-STRATEGY.md)          |
| ↓ delivered by | `284997a` docs(search): REVIEW-PHASE-2 + TX-18 Lighthouse baseline (4 JSONs + README) · artefato: `docs/performance/lighthouse-baseline-pre-busca.json` |

> Done = baseline JSON existe e está versionado. É pré-requisito de [TX-19](TX-19-gate-baseline-lighthouse-obrigatorio.md), que falha o gate se ela sumir.
