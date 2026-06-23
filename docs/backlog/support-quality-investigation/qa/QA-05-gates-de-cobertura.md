# QA-05 — Gates de cobertura e sweeps de teste retroativos

> **Type**: Q&A (quality activity)
> **Category**: quality gate / test execution
> **Layer**: Cross
> **Status**: ✅ Done (vivo, escalando)
> **Sprint**: 1+ (escala 10pp/sprint até 80%)

---

## Quality objective

Manter e fazer subir o gate de cobertura: começou em **40%** (Sprint 1, atingido com 82% efetivo / 88 testes) e sobe ~10pp por sprint até 80%. Inclui os **sweeps retroativos (backfill)** que fecharam gaps críticos sem cobertura — `apps/comments`, `apps/newsletter`, `AdminMetricsView`, fluxo JWT cookie E2E, defesa em profundidade de serializers — e os gates locais elevados da busca (`apps.search` ≥85%, `src/pages/Buscar` ≥80%). Política dura: PR não merge se a cobertura desce.

## Traceability ↑ (what it verifies)

| Verifies              | ID                   | Where                                                                                                       |
| --------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------- |
| Política de testes    | gate de cobertura §6 | [`testing-standards.md`](../../../tests/testing-standards.md) · [QA-01](QA-01-adocao-politica-de-testes.md) |
| Gates locais da busca | apps.search ≥85%     | [TEST-STRATEGY §6.3](../../../specs/busca-editorial/TEST-STRATEGY.md)                                       |

## Activity & artifacts ↓ (what it produces)

| Artifact        | Reference                                                                                                                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Gate na esteira | `--cov-fail-under` em `.github/workflows/ci.yml` ([TX-ci](../support/TX-ci-esteira-cobertura.md))                                                                                                                                                |
| Sweeps backfill | `4a84011` apps/comments (23) · `daa2c5f` apps/newsletter (13) · `4e1ff29` AdminMetricsView (25) · `5d0f5ed` JWT cookie flow E2E (10, 45→74%) · `70a3d43` serializers + Article E2E (25, 74→80%) · `ec257b2` auth/role + ban + regression C1 (26) |
| Setup pytest    | `992e0ca` setup pytest-django + fixtures de role (A24)                                                                                                                                                                                           |
| Report-exemplo  | `fb0fef0` primeiro report (88 testes, 82% cov)                                                                                                                                                                                                   |

> A esteira que aplica o gate é a [TX-ci](../support/TX-ci-esteira-cobertura.md). O blocker de factory-boy sem `factories.py` está em [ISS-03](../issues/ISS-03-factory-boy-sem-factories.md).
