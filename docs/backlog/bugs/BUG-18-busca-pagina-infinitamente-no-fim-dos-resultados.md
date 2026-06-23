# BUG-18 — Busca tenta paginar infinitamente quando os resultados acabam

> **Type**: Bug (defect) · _orig. Bug 6 (DESIGN/TEST-STRATEGY da busca)_
> **Severity**: 🟠 High
> **Layer**: Frontend
> **Status**: ✅ Verified
> **Sprint**: 4 · **Reported**: 09/06/2026

---

## Defect (observed × expected)

- **Observed**: no hook `useSearch`, `getNextPageParam` devolvia `last.next_cursor` cru. Quando o servidor sinalizava fim dos resultados com `next_cursor === null`, o TanStack Query interpretava `null` como cursor válido vazio e seguia buscando — fetch infinito no fim da lista.
- **Expected**: ao chegar ao fim dos resultados (`next_cursor === null`), a busca para de paginar (`hasNextPage === false`).

## Steps to reproduce

1. Buscar um termo com poucos resultados.
2. Rolar até o fim da lista.
3. A busca dispara requisições repetidas em vez de parar.

## Causa raiz (curto)

`getNextPageParam` sem coalescência `?? undefined`: `null` é tratado como página seguinte válida.

## Traceability ↑ (what this defect VIOLATES)

| Violates | ID                                                              | Where                                                           |
| -------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| Feature  | `F-30` — Busca por texto livre                                  | [F-30](../features/F-30-busca-texto-livre.md)                   |
| Epic     | `EP-10` — Busca editorial                                       | [EP-10](../epics/EP-10-busca-editorial.md)                      |
| ADR      | ADR-027 (`useDebouncedValue` + URL SSOT + Bug 6 `?? undefined`) | [REVIEW-PHASE-3](../../specs/busca-editorial/REVIEW-PHASE-3.md) |

## Origin ← (where it came from)

- Triaged from spec/review: DESIGN + TEST-STRATEGY + REVIEW-PHASE-3 da busca editorial (orig. **Bug 6**).

## Resolution ↓ (traceability of the fix)

| Artifact        | Reference                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------ |
| Fix Task        | `T30.1.X7` · `[front]`                                                                                             |
| Commit / PR     | `2259605` — feat(buscar): types + searchService + useSearch hook (Bug 6 fix) [T30.1.16, T30.1.X7]                  |
| Regression test | `src/.../useSearch.test.tsx:54-58` — `next_cursor=null` → `hasNextPage===false` (**vermelho antes, verde depois**) |
