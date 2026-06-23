# TX-19 — Falha da esteira quando a linha de base some

> **Type**: Task (cross-cutting `TX`)
> **Layer**: Tooling (CI gate)
> **Status**: ⏳ Pending
> **Sprint**: 4/5

---

## What & why

Garantir, por verificação na esteira, que a linha de base de TX-18 **realmente foi executada** antes de o gate de TX-16 confiar nela. O passo `lhci` deve falhar com `[ -f docs/performance/lighthouse-baseline-pre-busca.json ]` ausente — fechando a brecha §9.9 do TEST-STRATEGY ("como o CI sabe que o baseline foi feito?"). Sem esse `TX`, alguém pula TX-18 e o `lhci` compararia contra nada.

> Verificação cross-cutting da própria esteira → `TX`.

## Traceability

| Direction      | Links to                                                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ↑ motivated by | [TX-18](TX-18-baseline-lighthouse-pre-busca.md) (depende dela) · [TX-16](TX-16-gate-lighthouse-ci.md) · [TEST-STRATEGY §9.9](../../../specs/busca-editorial/TEST-STRATEGY.md) |
| ↓ delivered by | `<step de verificação em lhci.yml — PENDENTE>`                                                                                                                                |

> Done = o passo `lhci` aborta o PR se o arquivo de baseline não estiver presente.
